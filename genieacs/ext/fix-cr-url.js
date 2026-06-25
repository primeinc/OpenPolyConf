"use strict";

// Called from the inform provision script on every Inform.
// Saves the phone's real CR URL to _phoneCrUrl before overwriting
// ConnectionRequestURL with the relay URL.
//
// Why the relay? GenieACS NBI uses HTTP/1.1 for connection requests.
// Polycom VVX 5.9.x drops the TCP connection after the 401 Digest challenge
// when using HTTP/1.1 keep-alive, causing GenieACS to report "Device is offline".
// The backend relay re-sends the CR using HTTP/1.0 which the phone accepts.
//
// BOOTSTRAP race: on first-ever INFORM the device may not yet be committed
// to MongoDB when the provision script runs.  The ext retries via
// applyFixWithRetry until the document appears and then sets the relay URL.
//
// GenieACS 1.2.x arg convention: the provision script's ext() args array is
// serialised as a CSV string and passed as args[0].  We split on the first
// comma to recover deviceId.  informedCrUrl is always "" since we no longer
// declare ConnectionRequestURL in the provision script (see INFORM_SCRIPT in
// seed_genieacs.py); storedUrl from MongoDB is used instead.

const { MongoClient } = require("mongodb");
const MONGO_URL =
  process.env.GENIEACS_MONGODB_CONNECTION_URL || "mongodb://mongo:27017/genieacs";

function buildRelayUrl(deviceId) {
  const b64 = Buffer.from(deviceId).toString("base64url");
  return "http://backend:8000/api/v1/acs/cr-relay/" + b64;
}

function applyFix(deviceId, informedCrUrl) {
  const relayUrl = buildRelayUrl(deviceId);
  const client = new MongoClient(MONGO_URL);
  return client
    .connect()
    .then(() => {
      const col = client.db("genieacs").collection("devices");
      return col.findOne({ _id: deviceId }).then((dev) => {
        if (!dev) return "not-found";

        const ms =
          dev.Device &&
          dev.Device.ManagementServer &&
          dev.Device.ManagementServer.ConnectionRequestURL;
        const storedUrl = ms && ms._value;

        // Determine the real phone URL to save.
        // Prefer the INFORM session value (args[1]) since it reflects what the
        // phone just reported. Fall back to the stored URL only if it is not
        // already the relay URL.
        const phoneUrl =
          (informedCrUrl && !informedCrUrl.startsWith("http://backend:") && informedCrUrl) ||
          (storedUrl && !storedUrl.startsWith("http://backend:") && storedUrl) ||
          null;

        if (!phoneUrl) {
          // Both stored and informed URLs are relay URLs (or missing).
          // _phoneCrUrl should already be set from a previous run.
          if (dev._phoneCrUrl) return "no-change";
          return "missing-phone-url";
        }

        const updates = {
          "Device.ManagementServer.ConnectionRequestURL._value": relayUrl,
          _phoneCrUrl: phoneUrl,
        };
        return col
          .updateOne({ _id: deviceId }, { $set: updates })
          .then(() => "fixed:" + relayUrl);
      });
    })
    .then((result) => {
      client.close().catch(() => {});
      return result;
    })
    .catch((err) => {
      client.close().catch(() => {});
      return "error:" + err.message;
    });
}

function applyFixWithRetry(deviceId, informedCrUrl, delays) {
  if (!delays.length) return;
  setTimeout(() => {
    applyFix(deviceId, informedCrUrl)
      .then((result) => {
        if (result === "not-found") {
          applyFixWithRetry(deviceId, informedCrUrl, delays.slice(1));
        }
      })
      .catch(() => {});
  }, delays[0]);
}

exports.fixCrUrl = function (args, callback) {
  // GenieACS 1.2.x serialises the ext args array as a CSV string and passes
  // it as args[0].  Split on the first comma to recover deviceId and crUrl.
  const csv = args[0] || "";
  const commaIdx = csv.indexOf(",");
  const deviceId = commaIdx >= 0 ? csv.slice(0, commaIdx) : csv;
  const informedCrUrl = commaIdx >= 0 ? csv.slice(commaIdx + 1) : "";

  applyFix(deviceId, informedCrUrl).then((result) => {
    callback(null, result);
    if (result === "not-found") {
      applyFixWithRetry(deviceId, informedCrUrl, [5000, 15000, 30000]);
    } else {
      // Re-apply after 5 s in case the CWMP session commit overwrites
      // ConnectionRequestURL back to the phone's native URL.
      setTimeout(() => applyFix(deviceId, informedCrUrl).catch(() => {}), 5000);
    }
  });
};
