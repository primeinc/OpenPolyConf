# Multi-Tenant Guide

## Architecture

Single PostgreSQL database with `tenant_id` columns on all tenant-scoped tables. Every API query for non-GlobalAdmin users automatically filters by `current_user.tenant_id`.

## Roles

| Role | Description |
|------|-------------|
| GlobalAdmin | Full access to all tenants, can create/delete tenants and users |
| TenantAdmin | Full access within their tenant: phones, users, templates, firmware, backup |
| Technician | Can provision, reboot, and manage phones. Cannot create tenants or users |
| ReadOnly | Read-only access to all resources in their tenant |

## Creating a Tenant

Only GlobalAdmin can create tenants.

1. Log in as GlobalAdmin
2. Go to **Tenants** → **Add Tenant**
3. Fill in:
   - **Slug**: URL-safe identifier (e.g. `acme-corp`) — appears in provisioning URLs
   - **Name**: Display name
   - **Default SIP Server**: PBX hostname for this tenant
   - **Default SIP Port**: Usually 5060

## Provisioning URL Structure

```
https://provision.yourcompany.com/polycom/{tenant-slug}/000000000000.cfg
https://provision.yourcompany.com/polycom/{tenant-slug}/{mac}.cfg
```

Configure DHCP Option 66 to point phones to the tenant root:
```
https://provision.yourcompany.com/polycom/{tenant-slug}
```

## Tenant Isolation

- Users only see resources belonging to their tenant
- `tenant_id` is enforced in `api/v1/deps.py` before any router logic runs
- GlobalAdmin can switch between tenants using the TenantSwitcher in the top bar
