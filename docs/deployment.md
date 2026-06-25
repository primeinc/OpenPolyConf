# Production Deployment Guide

## Server Requirements

| Resource | Minimum | Recommended |
|----------|---------|-------------|
| CPU | 2 cores | 4 cores |
| RAM | 4 GB | 8 GB |
| Disk | 20 GB | 100 GB |
| OS | Ubuntu 22.04 | Ubuntu 22.04 |

## Pre-Deployment Checklist

**Security:**
- [ ] All `.env` passwords changed from defaults
- [ ] `SECRET_KEY` generated with `make keygen` (64+ char hex)
- [ ] `FERNET_KEY` generated with `make keygen`
- [ ] `ENVIRONMENT=production` set
- [ ] `ALLOWED_ORIGINS` limited to your domain

**Network:**
- [ ] DNS A record pointing to server IP
- [ ] Ports 80 and 443 open
- [ ] Port 7547 open if phones need direct TR-069 access

**TLS:**
- [ ] `make certbot` run successfully
- [ ] Certificate auto-renewal configured

**Backups:**
- [ ] Daily backup cron job configured
- [ ] Restore procedure tested

## Updating OpenPolyConf

```bash
cd /opt/openpolyconf
git pull origin main
make build
make down
make up
make migrate
```

## Firewall (UFW)

```bash
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 7547/tcp  # Only if phones connect directly to GenieACS
ufw enable
```

## Certificate Auto-Renewal

```cron
0 3 1 * * /opt/openpolyconf/scripts/certbot-renew.sh >> /var/log/certbot-renew.log 2>&1
```

## Monitoring

```bash
# Platform health
curl https://provision.yourcompany.com/health

# Container resource usage
docker stats

# Disk usage
du -sh data/*/
```

## Scaling

For 1000+ phones:
- Increase uvicorn workers: `--workers 8` in `backend/Dockerfile`
- Increase PostgreSQL pool: `pool_size=20, max_overflow=40` in `db/session.py`
- Consider external PostgreSQL instance
- Use CDN or load balancer for provisioning endpoints
