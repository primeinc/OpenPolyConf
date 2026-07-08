# Installation Guide

## Requirements

- **Docker** 24+ with the Compose plugin (`docker compose version`), **or**
  **Podman** 5+ with a compose provider (`podman compose version` must work —
  install docker-compose or podman-compose). The Makefile auto-detects the
  engine; override with `make CONTAINER_ENGINE=podman <target>`.
- **Linux** — Ubuntu 22.04 LTS or Debian 12 recommended
- Ports **80**, **443**, and **7547** open in your firewall
- A domain or static IP that your phones can reach

> Phones must be able to reach port 80/443 for HTTP provisioning and port 7547
> for TR-069 (CWMP). Both can be the same server.

---

## Option A — One Command (Recommended)

```bash
git clone https://github.com/yourusername/openpolyconf.git
cd openpolyconf
make install
```

This runs the setup wizard, builds all images, starts services, runs database
migrations, and seeds the initial admin user. At the end it prints:

```
  App URL:       http://<your-host>
  Provisioning:  http://<your-host>/polycom/<tenant-slug>
  ACS CWMP:      http://<your-host>/cwmp
  Admin login:   your@email.com
```

---

## Option B — Step by Step

### 1. Clone the repo

```bash
git clone https://github.com/yourusername/openpolyconf.git
cd openpolyconf
```

### 2. Run the setup wizard

```bash
make setup
```

You will be prompted for:
- **APP_HOST** — the IP or hostname phones will use (e.g. `192.168.1.100` or `provision.company.com`)
- **Admin email + password** — your OpenPolyConf login
- **GenieACS password** — the GenieACS UI login
- **Certbot email** — for Let's Encrypt (optional; a self-signed cert is generated if skipped)

All secrets (JWT key, Fernet key, ACS password) are auto-generated and written
to `.env`. Keep that file safe and never commit it.

### 3. Build images

```bash
make build
```

First build takes 3–5 minutes.

### 4. Start services

```bash
make up
```

### 5. Run migrations and seed

```bash
make init
```

This runs Alembic migrations and creates the initial GlobalAdmin user.

### 6. Open the app

Navigate to `http://<APP_HOST>` and log in.

---

## Updating

```bash
git pull
make build
make up
make migrate
```

Migrations are safe to re-run; they skip already-applied changes.

---

## Let's Encrypt TLS

If you have a public domain pointed at this server:

```bash
make certbot
```

This calls Certbot with your domain and email from `.env`. Certificates renew
automatically via the `certbot-renew.sh` cron script.

For a **self-signed cert** (internal/lab use), no action is needed — one is
generated automatically on first `make up`.

---

## Firewall

| Port | Protocol | Purpose |
|------|----------|---------|
| 80 | TCP | HTTP (Certbot, phone provisioning fallback) |
| 443 | TCP | HTTPS (web UI + phone provisioning) |
| 7547 | TCP | TR-069 CWMP (GenieACS, phone ACS check-in) |

No other ports need to be exposed publicly. The GenieACS NBI (7557), Postgres
(5432), and MongoDB (27017) are internal-only.

---

## Uninstall / Full Reset

```bash
make erase
```

Removes all containers, images, and the `./data/` directory. Irreversible.

---

## Troubleshooting

See [troubleshooting.md](troubleshooting.md) for common issues:
- Phone not picking up config
- SIP registration failures
- GenieACS not discovering phones
- Certificate errors
