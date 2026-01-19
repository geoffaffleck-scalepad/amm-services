# Database Contract (Ingestion RDS)

This service reads and (for org metadata) writes to the ingestion Postgres RDS. **This repo does not run migrations**; the ingestion repo/team owns DDL and applies migrations to the shared database.

To keep this service decoupled from table naming, table names are configurable via env vars (see `.env.example`). The schemas below describe the minimum columns this service expects.

## 1) Auth / Access Control

### `partner_users` (`DB_TABLE_PARTNER_USERS`)

Used to derive authorization and partner scope from the Cognito `sub`.

Required columns:

- `sub TEXT PRIMARY KEY`
- `role TEXT NOT NULL` (`platform_admin|partner_admin|partner_editor|partner_viewer`)
- `partner_id TEXT NULL` (required for non-`platform_admin`)
- `status TEXT NOT NULL` (`active|inactive|suspended`)

## 2) Org Tables (writeable by this service)

### `partners` (`DB_TABLE_PARTNERS`)

Required columns:

- `id TEXT PRIMARY KEY`
- `name TEXT NOT NULL`
- `status TEXT NOT NULL` (`active|inactive|suspended`)

### `tenants` (`DB_TABLE_TENANTS`)

Required columns:

- `id TEXT PRIMARY KEY`
- `partner_id TEXT NOT NULL` (FK-ish to partners.id)
- `name TEXT NOT NULL`
- `status TEXT NOT NULL` (`active|inactive|suspended`)
- `config JSONB NOT NULL DEFAULT '{}'::jsonb`

### `departments` (`DB_TABLE_DEPARTMENTS`)

Required columns:

- `id UUID PRIMARY KEY`
- `tenant_id UUID NOT NULL`
- `name TEXT NOT NULL`
- `description TEXT NULL`

### `users` (`DB_TABLE_USERS`)

Used as a directory for department assignment and contributor counts (but **not** for user-level usage reporting).

Required columns:

- `id UUID PRIMARY KEY`
- `tenant_id UUID NOT NULL`
- `user_key TEXT NOT NULL` (opaque stable identifier)
- `username TEXT NULL`
- `department_id UUID NULL`

Recommended unique index:

- `UNIQUE (tenant_id, user_key)`

## 3) Devices + Settings (read-only)

### `devices` (`DB_TABLE_DEVICES`)

Required columns:

- `id UUID PRIMARY KEY`
- `tenant_id UUID NOT NULL`
- `partner_id UUID NOT NULL`
- `unique_key TEXT NULL`
- `os_name TEXT NULL`
- `os_version TEXT NULL`
- `agent_version TEXT NULL`
- `installed_at_utc TIMESTAMPTZ NULL`
- `last_seen_at_utc TIMESTAMPTZ NULL`
- `status TEXT NULL` (`active|retired|blocked`)

For tenant-scoped queries (no department dimension), the API does not apply suppression and returns `contributor_count=null` in the response. The tenant-level serving tables do not need to include `contributor_count`.

Small-tenant override (current behavior): if the tenant has fewer than the threshold users in the directory (`users` table), suppression is not applied.

For cross-day or cross-department rollups, contributor counts are conservatively combined using `MAX(contributor_count)` across included daily rows (privacy-safe but may over-suppress).
