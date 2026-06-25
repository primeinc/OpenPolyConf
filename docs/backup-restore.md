# Backup & Restore Guide

## What Is Backed Up

- All tenant configurations and settings
- All phone records (SIP passwords remain Fernet-encrypted)
- Templates and config_data
- Last 10 config revisions per phone
- Backup job metadata

**Not included:**
- Firmware binaries (back up `./data/firmware/` separately)
- MongoDB/GenieACS state (phones re-register automatically)

## Creating a Backup

### Via UI
Go to **Backup & Restore** → **Create Backup** → select type → **Start Backup** → download when complete.

### Via CLI
```bash
make backup
```

## Backup Location

All backups stored in `./data/backups/`:
```
openpolyconf_{type}_{YYYYMMDD_HHMMSS}.tar.gz
```

## Scheduling Automatic Backups

```cron
# Daily at 2 AM
0 2 * * * cd /opt/openpolyconf && make backup >> /var/log/openpolyconf-backup.log 2>&1
```

## Restoring from Backup

```bash
# Via Makefile
make restore FILE=./data/backups/openpolyconf_full_20240101_020000.tar.gz

# Via script
./scripts/restore.sh ./data/backups/openpolyconf_full_20240101_020000.tar.gz
```

**Warning:** Restore overwrites existing data. Always take a fresh backup before restoring.

## Backing Up PostgreSQL Directly

```bash
docker compose exec postgres pg_dump -U openpolyconf openpolyconf | gzip > pg_$(date +%Y%m%d).sql.gz
```

## Backing Up Firmware Files

```bash
tar -czf firmware_$(date +%Y%m%d).tar.gz ./data/firmware/
```
