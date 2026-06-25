# Troubleshooting Guide

## Phone Not Provisioning

**Check DHCP Option 66** is delivering the correct URL:
```bash
tcpdump -i eth0 -v port 67 or port 68
```

**Verify DNS resolution** from the phone's network:
```bash
nslookup provision.yourcompany.com
```

**Test the provisioning endpoint directly:**
```bash
curl -v https://provision.yourcompany.com/polycom/your-slug/000000000000.cfg
```

VVX phones **require a valid TLS certificate**. Self-signed certs will be rejected without manual configuration on the phone.

**Check backend logs:**
```bash
make logs SVC=backend
docker compose exec nginx tail -f /var/log/nginx/provisioning.log
```

## Phone Config Not Updating

Force a provisioning check on the phone:
- **Menu** → **Settings** → **Advanced** → **Admin Settings** (password: `456`) → **Network Configuration** → **Provisioning Server** → **Check for Updates**

Verify the config endpoint returns the expected XML:
```bash
curl -s https://provision.yourcompany.com/polycom/your-slug/0004F2123456.cfg
```

Use **Config Preview** in the UI: **Phones** → edit phone → **Config Tab** → **Preview XML**.

## SIP Registration Failing

Check the rendered XML for these values:
- `reg.1.address` — should match the extension
- `reg.1.auth.password` — should be the correct SIP password (in plaintext in the XML)
- `voIpProt.SIP.registrar.address` — should point to the correct PBX
- `voIpProt.SIP.transport` — must match what the PBX expects (UDP/TCP/TLS)

Use the rollback feature to revert to a known-working config revision.

## GenieACS Not Discovering Phones

Option 66 (HTTP provisioning) and TR-069 (ACS URL) are separate:
- **Option 66** → `https://provision.yourcompany.com/polycom` (OpenPolyConf)
- **TR-069 ACS URL** → `http://your-server:7547` (GenieACS CWMP)

Configure TR-069 on the phone manually or via the provisioning XML using the ACS Setup page credentials.

Check GenieACS CWMP logs:
```bash
make logs SVC=genieacs-cwmp
```

Verify port 7547 is reachable:
```bash
telnet your-server 7547
```

## Database Migration Errors

```bash
docker compose exec backend alembic current
docker compose exec backend alembic history
docker compose exec backend alembic heads
```

## Container Won't Start

```bash
docker compose ps
make logs SVC=backend
make logs SVC=postgres
```

## Reset for Development (Destructive)

```bash
docker compose down
rm -rf data/postgres data/mongo
make up && make migrate && make seed
```
