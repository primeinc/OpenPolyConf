#!/usr/bin/env python3
"""
GenieACS one-shot seed script.

Polls the GenieACS NBI until it is ready, then creates all provisions,
presets, and the admin user.  Exits 0 on success.

This replaces the manual "database initialization wizard" in the GenieACS UI.

Environment variables:
  GENIEACS_NBI_URL          default: http://genieacs-nbi:7557
  GENIEACS_ADMIN_PASSWORD   default: admin
  POLL_INTERVAL_SECS        default: 5
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error

NBI = os.environ.get("GENIEACS_NBI_URL", "http://genieacs-nbi:7557").rstrip("/")
ADMIN_PW = os.environ.get("GENIEACS_ADMIN_PASSWORD", "admin")
POLL = int(os.environ.get("POLL_INTERVAL_SECS", "5"))

# ---------------------------------------------------------------------------
# Provision scripts
# ---------------------------------------------------------------------------

# Clears the cached data model on first contact so GenieACS does a full walk.
BOOTSTRAP_SCRIPT = """\
const now = Date.now();
clear("Device", now);
clear("InternetGatewayDevice", now);
"""

# Refreshes basic device parameters hourly (hardware version, WAN IP, SSID…).
DEFAULT_SCRIPT = """\
const hourly = Date.now(3600000);

declare("InternetGatewayDevice.DeviceInfo.HardwareVersion", { path: hourly, value: hourly });
declare("InternetGatewayDevice.DeviceInfo.SoftwareVersion", { path: hourly, value: hourly });
declare("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.ExternalIPAddress", { path: hourly, value: hourly });
declare("InternetGatewayDevice.WANDevice.*.WANConnectionDevice.*.WANIPConnection.*.MACAddress", { path: hourly, value: hourly });
declare("InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.SSID", { path: hourly, value: hourly });
declare("InternetGatewayDevice.LANDevice.*.WLANConfiguration.*.KeyPassphrase", { path: hourly, value: 1 });
declare("InternetGatewayDevice.LANDevice.*.Hosts.Host.*.HostName", { path: hourly, value: hourly });
declare("InternetGatewayDevice.LANDevice.*.Hosts.Host.*.IPAddress", { path: hourly, value: hourly });
declare("InternetGatewayDevice.LANDevice.*.Hosts.Host.*.MACAddress", { path: hourly, value: hourly });
"""

# Runs on every Inform.  Sets CPE credentials + inform interval, then applies
# the OpenPolyConf CR-relay fix needed for Polycom VVX 5.9.x HTTP/1.0 quirk.
INFORM_SCRIPT = """\
const now = Date.now();
const daily = now - (now % 86400000);

// Deterministic CPE username = GenieACS device ID
const idParam = declare("DeviceID.ID", { value: 1 });
const username = idParam.value[0];

// Deterministic password derived from device ID (reproducible across restarts)
let seed = 0;
for (let i = 0; i < username.length; i++) {
  seed = (seed << 5) - seed + username.charCodeAt(i);
  seed |= 0;
}
const password = Math.abs(seed).toString(36);

// Polycom VVX uses TR-181 (Device.*). Set CPE credentials so GenieACS can
// send authenticated Connection Requests back to the phone.
// declare(path, refreshSpec, assignSpec) — refreshSpec uses daily timestamp so we
// only re-push if the phone's value is stale; assignSpec sets the new value.
declare("Device.ManagementServer.ConnectionRequestUsername", { value: daily }, { value: username });
declare("Device.ManagementServer.ConnectionRequestPassword", { value: daily }, { value: password });
declare("Device.ManagementServer.PeriodicInformEnable",     { value: daily }, { value: true });
declare("Device.ManagementServer.PeriodicInformInterval",   { value: daily }, { value: 300 });

// OpenPolyConf: rewrite ConnectionRequestURL to the backend relay.
// Polycom VVX drops HTTP/1.1 keep-alive after the Digest 401 challenge;
// the relay re-sends via HTTP/1.0 which the phone accepts.
// Do NOT declare ConnectionRequestURL here — declaring it with a short TTL
// forces a GetParameterValues each session and the session-commit overwrites
// the relay URL we just stored.  The ext reads the native URL directly from
// MongoDB (written from the Inform ParameterList before scripts run).
ext("fix-cr-url", "fixCrUrl", [username, ""]);
"""

# ---------------------------------------------------------------------------
# Preset definitions  (channel → provision mapping)
# ---------------------------------------------------------------------------
PRESETS = [
    {"_id": "bootstrap", "weight": 0, "channel": "bootstrap",
     "configurations": [{"type": "provision", "name": "bootstrap"}]},
    {"_id": "default",   "weight": 0, "channel": "default",
     "configurations": [{"type": "provision", "name": "default"}]},
    {"_id": "inform",    "weight": 0, "channel": "inform",
     "configurations": [{"type": "provision", "name": "inform"}]},
]

PROVISIONS = [
    {"_id": "bootstrap", "script": BOOTSTRAP_SCRIPT},
    {"_id": "default",   "script": DEFAULT_SCRIPT},
    {"_id": "inform",    "script": INFORM_SCRIPT},
]

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def nbi_get(path):
    req = urllib.request.Request(f"{NBI}{path}")
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


def nbi_put(path, body):
    # GenieACS NBI: /provisions/{id} expects raw JavaScript (text/javascript).
    # All other endpoints (/presets, /users) use application/json.
    if "/provisions/" in path:
        data = body.get("script", body) if isinstance(body, dict) else body
        if isinstance(data, str):
            data = data.encode()
        ct = "text/javascript"
    else:
        data = json.dumps(body).encode()
        ct = "application/json"
    req = urllib.request.Request(
        f"{NBI}{path}",
        data=data,
        method="PUT",
        headers={"Content-Type": ct},
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.status


def wait_for_nbi():
    print("Waiting for GenieACS NBI…", flush=True)
    while True:
        try:
            nbi_get("/provisions")
            print("GenieACS NBI is up.", flush=True)
            return
        except Exception:
            print(f"  not ready, retrying in {POLL}s…", flush=True)
            time.sleep(POLL)


def seed():
    wait_for_nbi()

    # ----- provisions -----
    try:
        existing = {p["_id"] for p in nbi_get("/provisions")}
    except Exception:
        existing = set()

    for prov in PROVISIONS:
        action = "update" if prov["_id"] in existing else "create"
        status = nbi_put(f"/provisions/{prov['_id']}", prov)
        print(f"  provision '{prov['_id']}': {action} → HTTP {status}", flush=True)

    # ----- presets -----
    try:
        existing_presets = {p["_id"] for p in nbi_get("/presets")}
    except Exception:
        existing_presets = set()

    for preset in PRESETS:
        action = "update" if preset["_id"] in existing_presets else "create"
        status = nbi_put(f"/presets/{preset['_id']}", preset)
        print(f"  preset '{preset['_id']}': {action} → HTTP {status}", flush=True)

    # ----- admin user -----
    try:
        existing_users = {u["_id"] for u in nbi_get("/users")}
    except Exception:
        existing_users = set()

    if "admin" not in existing_users:
        # GenieACS stores passwords as bcrypt hashes.
        # We pass the plaintext and let the NBI hash it.
        status = nbi_put("/users/admin", {"_id": "admin", "password": ADMIN_PW})
        print(f"  user 'admin': create → HTTP {status}", flush=True)
    else:
        print("  user 'admin': already exists, skipping", flush=True)

    print("GenieACS seed complete.", flush=True)


if __name__ == "__main__":
    try:
        seed()
    except Exception as e:
        print(f"ERROR: {e}", file=sys.stderr, flush=True)
        sys.exit(1)
