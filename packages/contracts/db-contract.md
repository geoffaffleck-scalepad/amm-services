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

- `id BIGSERIAL PRIMARY KEY`
- `tenant_id TEXT NOT NULL`
- `name TEXT NOT NULL`
- `description TEXT NULL`

### `users` (`DB_TABLE_USERS`)

Used as a directory for department assignment and contributor counts (but **not** for user-level usage reporting).

Required columns:

- `tenant_id TEXT NOT NULL`
- `user_key TEXT NOT NULL` (opaque stable identifier)
- `username TEXT NULL`
- `department_id BIGINT NULL`

Recommended unique index:

- `UNIQUE (tenant_id, user_key)`

### `user_department_history` (`DB_TABLE_USER_DEPARTMENT_HISTORY`)

Used to support “department at time of activity” serving-layer joins.

Required columns:

- `tenant_id TEXT NOT NULL`
- `user_key TEXT NOT NULL`
- `department_id BIGINT NOT NULL`
- `effective_from_date DATE NOT NULL`
- `effective_to_date DATE NULL`

Recommended indexes:

- `(tenant_id, user_key, effective_from_date, effective_to_date)`
- partial index for open rows: `(tenant_id, user_key) WHERE effective_to_date IS NULL`

## 3) Devices + Settings (read-only)

### `devices` (`DB_TABLE_DEVICES`)

Required columns:

- `id TEXT PRIMARY KEY` (server device_id)
- `tenant_id TEXT NOT NULL`
- `client_device_id TEXT NULL`
- `os TEXT NULL`
- `os_version TEXT NULL`
- `os_family TEXT NULL`
- `agent_version TEXT NULL`
- `installed_at_utc TIMESTAMPTZ NULL`
- `last_seen_at_utc TIMESTAMPTZ NULL`
- `status TEXT NULL` (`active|retired|blocked`)

### `device_information` (`DB_TABLE_DEVICE_INFORMATION`)

This API reads “latest snapshot” by `updated_at_utc` and may optionally serve history.

Required columns:

- `tenant_id TEXT NOT NULL`
- `device_id TEXT NOT NULL`
- `updated_at_utc TIMESTAMPTZ NULL`
- plus any device info fields you want to serve (hostname, model, cpu, ram, etc.)

For tenant-scoped queries (no department dimension), the API does not apply suppression and returns `contributor_count=null` in the response. The tenant-level serving tables do not need to include `contributor_count`.

Small-tenant override (current behavior): if the tenant has fewer than the threshold users in the directory (`users` table), suppression is not applied.

For cross-day or cross-department rollups, contributor counts are conservatively combined using `MAX(contributor_count)` across included daily rows (privacy-safe but may over-suppress).
