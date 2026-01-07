# Webapp Backend API – Endpoints & Cookbook

This is the **source-of-truth** endpoint inventory for the Scalepad webapp backend API (this repo).

It is written to be copy/pasted into the webapp repository to build the UI.

## 0) Conventions

### Base URL

- Direct ALB (dev/default Terraform): `http://scalepad-agent-alb-2122078265.us-east-2.elb.amazonaws.com` (ALB → ECS)
- Browser / production: **must be HTTPS**. If the UI is served over HTTPS, calling an `http://...` API is blocked by browsers as mixed-content.
  - Preferred: put an HTTPS edge in front (API Gateway or CloudFront) and use that `https://...` base URL.
  - Best UX: route `/v1/*` through the same CloudFront distribution that serves the UI, then the webapp can call a same-origin relative URL like `/v1/auth/login` (no mixed-content, no CORS complexity).
- Public API routes are under: `/v1/...`
- Internal API routes are under: `/internal/v1/...`
- Swagger/OpenAPI UI (public surface): `GET /docs`
- OpenAPI JSON (public surface): `GET /docs-json`
- Swagger/OpenAPI UI (internal surface, auth required): `GET /internal/docs`
- OpenAPI JSON (internal surface, auth required): `GET /internal/docs-json`

### Request IDs

- Request header: `x-request-id` (optional)
- If not provided, the API generates one and returns it on every response as `x-request-id`.
- Correlate errors via the `x-request-id` response header (error bodies follow the platform `errors[]` contract).

### Auth

There are **two layers**:

1) **Cognito authentication** (proves identity):
   - The UI can obtain tokens using the public `/v1/auth/*` endpoints.
2) **Partner scope authorization** (proves access):
   - Protected endpoints require the caller’s Cognito `sub` to exist in the shared Postgres table `partner_users`.

Important: successfully logging in to Cognito does **not** grant access to partner/tenant resources until the user is provisioned in `partner_users`.

### Roles

Role precedence (highest → lowest):

- `platform_admin`
- `partner_admin`
- `partner_editor`
- `partner_viewer`

Role enforcement rules:

- `platform_admin` is global (all partners/tenants).
- All other roles are partner-scoped; partner scope is derived from `partner_users.partner_id`.
- Resource endpoints return **404** when the resource is out-of-scope (anti-enumeration).

### Authorization header

All protected routes require:

```
Authorization: Bearer <access_token>
```

This API accepts Cognito JWTs and prefers **access tokens** for public API standards compliance.

### Pagination

List endpoints use a consistent envelope:

```json
{
  "data": [],
  "total_count": 123,
  "next_cursor": "v1...."
}
```

- Request params:
  - `page_size` default: `50`
  - `page_size` max: `200`
  - `cursor` is an opaque token; treat it as a blob.

### Error contract

All errors use this shape:

```json
{
  "errors": [
    {
      "code": "VALIDATION_ERROR",
      "title": "Validation error",
      "detail": "Human readable summary"
    }
  ]
}
```

## 1) Quickstart cookbook (UI dev)

Set your base URL:

```bash
API_BASE="http://<alb_dns_name>"
```

### 1.1 Log in (Cognito) and capture `access_token`

```bash
curl -sS -H 'content-type: application/json' \
  -d '{"username":"you@example.com","password":"your-password"}' \
  "${API_BASE}/v1/auth/login"
```

Expected outcomes:

- **Tokens returned**:
  - `type: "tokens"`
  - copy `tokens.access_token` into your auth store (recommended)
- **Challenge returned** (NEW_PASSWORD_REQUIRED / MFA):
  - `type: "challenge"`
  - call `/v1/auth/respond` with `{ challenge_name, session, ... }`

### 1.2 Call a protected endpoint

```bash
ACCESS_TOKEN="..."
AUTH="Authorization: Bearer ${ACCESS_TOKEN}"

curl -sS -H "$AUTH" "${API_BASE}/v1/application-catalog?page_size=10"
```

If you see `401 unauthenticated` with “User not provisioned”, you need a `partner_users` row for this user’s `sub`.

### 1.3 Typical UI navigation flow

1) Partners (platform admins see all; partner users see their one):

```bash
curl -sS -H "$AUTH" "${API_BASE}/internal/v1/partners?page_size=50"
```

2) Tenants for a partner:

```bash
PARTNER_ID="..."
curl -sS -H "$AUTH" "${API_BASE}/internal/v1/partners/${PARTNER_ID}/tenants?page_size=50"
```

3) Tenant detail + devices:

```bash
TENANT_ID="..."
curl -sS -H "$AUTH" "${API_BASE}/internal/v1/tenants/${TENANT_ID}"
curl -sS -H "$AUTH" "${API_BASE}/internal/v1/tenants/${TENANT_ID}/devices?page_size=50"
```

4) Agent downloads (logged-in UI):

```bash
curl -sS -H "$AUTH" "${API_BASE}/v1/agent/releases/latest?channel=stable" | jq
curl -sS -H "$AUTH" "${API_BASE}/v1/agent/releases/latest?platform=macos&arch=arm64" | jq
```

Redirect endpoints are intended for use as normal link hrefs, but you can test with curl:

```bash
curl -sS -I -H "$AUTH" "${API_BASE}/v1/agent/downloads/latest?platform=windows"
```

## 2) Public endpoints (no bearer token required)

### Health

- `GET /healthz` → `{ "ok": true }`
- `GET /readyz` → `{ "ok": true }`

### Cognito auth (for UI)

These endpoints are intended for the web UI to obtain/refresh tokens and handle challenges.

#### `POST /v1/auth/signup`

Body:

```json
{ "email": "you@example.com", "password": "...", "partner_name": "Your Company (optional)" }
```

Behavior:

- Creates a Cognito user
- Creates a new `partner` record (no tenants)
- Creates a `partner_users` row for the Cognito `sub` with role `partner_admin`

#### `POST /v1/auth/confirm-signup`

Body:

```json
{ "username": "you@example.com", "confirmation_code": "123456" }
```

#### `POST /v1/auth/login`

Body:

```json
{ "username": "you@example.com", "password": "..." }
```

Response is one of:

```json
{
  "type": "tokens",
  "tokens": {
    "id_token": "...",
    "access_token": "...",
    "refresh_token": "...",
    "expires_in": 3600,
    "token_type": "Bearer"
  },
  "challenge": null
}
```

or:

```json
{
  "type": "challenge",
  "tokens": null,
  "challenge": {
    "challenge_name": "NEW_PASSWORD_REQUIRED",
    "session": "...",
    "challenge_parameters": {}
  }
}
```

#### `POST /v1/auth/respond`

Body (NEW_PASSWORD_REQUIRED example):

```json
{
  "challenge_name": "NEW_PASSWORD_REQUIRED",
  "session": "...",
  "username": "you@example.com",
  "new_password": "..."
}
```

Body (SOFTWARE_TOKEN_MFA example):

```json
{
  "challenge_name": "SOFTWARE_TOKEN_MFA",
  "session": "...",
  "username": "you@example.com",
  "mfa_code": "123456"
}
```

#### `POST /v1/auth/refresh`

Body:

```json
{ "refresh_token": "..." }
```

## 3) Protected endpoints (require bearer token)

All endpoints below require:

- `Authorization: Bearer <access_token>`
- the user’s `sub` to exist in `partner_users`

### 3.1 Org management (`org`)

#### Partners

- `POST /internal/v1/partners` (**platform_admin only**)
  - body: `{ name, status? }`
- `GET /internal/v1/partners` (any authenticated role; partner-scoped unless platform)
  - query: `status?`, `q?`, `page_size?`, `cursor?`
- `GET /internal/v1/partners/:partner_id` (in-scope)
- `PATCH /internal/v1/partners/:partner_id`
  - platform_admin: allowed
  - partner_admin: allowed for their own partner

#### Tenants

- `POST /internal/v1/partners/:partner_id/tenants` (**partner_editor+**)
  - body: `{ name, status?, config? }`
- `GET /internal/v1/partners/:partner_id/tenants` (in-scope)
  - query: `status?`, `q?`, `page_size?`, `cursor?`
- `GET /internal/v1/tenants/:tenant_id` (in-scope)
- `PATCH /internal/v1/tenants/:tenant_id` (**partner_editor+**)

#### Departments

- `POST /internal/v1/tenants/:tenant_id/departments` (**partner_editor+**)
  - body: `{ name, description? }`
- `GET /internal/v1/tenants/:tenant_id/departments` (in-scope)
- `PATCH /internal/v1/tenants/:tenant_id/departments/:department_id` (**partner_editor+**)
- `DELETE /internal/v1/tenants/:tenant_id/departments/:department_id` (**partner_editor+**)

### 3.2 Directory (`directory`)

#### Users

- `GET /internal/v1/tenants/:tenant_id/users` (in-scope)
  - query: `department_id?`, `q?`, `page_size?`, `cursor?`
- `PATCH /internal/v1/tenants/:tenant_id/users/:user_key` (**partner_editor+**)
  - body: `{ department_id, username? }`
- `POST /internal/v1/tenants/:tenant_id/users/bulk-department-assign` (**partner_editor+**)
  - body: `{ department_id, user_keys: [] }`

### 3.3 Devices (`devices`)

- `GET /internal/v1/tenants/:tenant_id/devices` (in-scope)
  - query filters: `status?`, `os?`, `os_family?`, `agent_version?`, `last_seen_from_utc?`, `last_seen_to_utc?`, `page_size?`, `cursor?`
- `GET /internal/v1/tenants/:tenant_id/devices/:device_id` (in-scope)

### 3.3.1 Installed software (`installed-software`)

Tenant-scoped read-only view backed by `installed_software_device_apps`.

- `GET /internal/v1/tenants/:tenant_id/devices/installed-software/apps` (in-scope)
  - query filters: `device_id?`, `app_key?`, `status?`, `page_size?`, `cursor?`

### 3.4 Settings / evidence (`settings`)

#### Device information (snapshot + history)

- `GET /internal/v1/tenants/:tenant_id/devices/information`
  - returns latest information row per device (paginated)
- `GET /internal/v1/tenants/:tenant_id/devices/:device_id/information`
  - returns latest information row for one device
- `GET /internal/v1/tenants/:tenant_id/devices/:device_id/information/history`
  - query: `updated_from_utc?`, `updated_to_utc?`
  - returns all matching rows (not paginated)
- `GET /internal/v1/tenants/:tenant_id/devices/information/history`
  - query: `updated_from_utc` (required), `updated_to_utc` (required), `page_size?`, `cursor?`
  - returns tenant-wide history (paginated)

#### Device settings (latest + history)

- `GET /internal/v1/tenants/:tenant_id/devices/:device_id/settings`
  - returns latest daily row (default: latest)
- `GET /internal/v1/tenants/:tenant_id/devices/:device_id/settings/history`
  - query: `date_from?`, `date_to?`
  - returns time-series rows

#### Tenant-wide device settings

- `GET /internal/v1/tenants/:tenant_id/devices/settings`
  - returns latest settings row per device (paginated)
  - query: `disk_encryption?`, `firewall?`, `page_size?`, `cursor?`
- `GET /internal/v1/tenants/:tenant_id/devices/settings/latest`
  - deprecated alias for the route above
- `GET /internal/v1/tenants/:tenant_id/devices/settings/history`
  - query: `date_from` (required), `date_to` (required), `page_size?`, `cursor?`
  - returns tenant-wide settings history (paginated)

#### User settings (existing behavior)

- `GET /internal/v1/tenants/:tenant_id/devices/:device_id/users/:user_key/settings`
  - query: `latest=true` (optional), or `date_from`/`date_to`
- `GET /internal/v1/tenants/:tenant_id/users/:user_key/settings`
  - query: `latest=true` (optional)
- `GET /internal/v1/tenants/:tenant_id/users/settings/latest`

### 3.5 Reports (`reports`) – aggregated only

Reporting endpoints never return user identifiers.

- `GET /internal/v1/tenants/:tenant_id/reports/app-activity`
  - query: `date_from`, `date_to`, `department_id?`, `group_by?`, `sort_by?`, `page_size?`, `cursor?`
- `GET /internal/v1/tenants/:tenant_id/reports/web-activity`
  - query: same as above
- `GET /internal/v1/tenants/:tenant_id/reports/departments/usage`
  - query: `date_from`, `date_to`
- `GET /internal/v1/tenants/:tenant_id/reports/web-activity/unmapped-domains`
  - query: `date_from`, `date_to`, `page_size?`, `cursor?`

Scope behavior:

- `app-activity` and `web-activity` are **tenant-scoped by default** (no department dimension) unless `department_id` is provided.
- `department_id` is the only signal that enables department-scoped reporting for these endpoints.
- `group_by` controls whether the response includes a day dimension (`group_by=day` vs totals across the range).
- If `date_from != date_to` (a multi-day range), the API always aggregates to **one row per identity** across the entire range (i.e., the response behaves like `group_by=department` and `activity_date` will be `null`).
- The API will not break out separate departments unless `department_id` is provided.

Privacy:

- Suppression threshold is `PRIVACY_MIN_GROUP_THRESHOLD` (default `5`).
- Suppression only applies to **department-scoped** reporting queries (`department_id` is provided).

### 3.6 Global application catalog (`catalog`) – read-only

- `GET /v1/application-catalog`
  - query: `q?`, `type?`, `vendor?`, `category?`, `page_size?`, `cursor?`
- `GET /v1/application-catalog/:application_id`

### 3.7 Enrollment token proxy (`enrollment-tokens`)

These proxy to the ingestion API server-to-server.

- `POST /v1/enrollment-tokens` (**partner_editor+**)
  - `tenant_id` can be provided either as a query param or in the JSON body; the proxy forwards it as a query param if ingestion requires it
  - the proxy also injects `tenant_id` into the JSON body if it is present in the query string and missing in the body (to match ingestion variants)
  - Forward an idempotency header (recommended): `Idempotency-Key: <uuid>`
- `GET /v1/enrollment-tokens` (**partner_editor+**)
  - query string is forwarded verbatim (e.g. `tenant_id=...` if required by ingestion)
- `DELETE /v1/enrollment-tokens/:token_id` (**partner_editor+**)

### 3.8 Debug (`debug`)

Admin-only troubleshooting endpoints (do not use for app logic).

- `GET /internal/v1/debug/db` (**Bearer token required**)
  - runs `SELECT 1` and returns the connected `host` + `database` (never returns credentials)
  - if the JWT includes `cognito:groups`, the caller must be in `partner_admin` or `platform_admin`
  - if groups are absent, any valid Cognito JWT can call this endpoint (dev ergonomics; helps diagnose DB bootstrap issues)

### 3.9 Agent Downloads (`agent-downloads`)

These endpoints are used by the webapp to show “Download Agent” buttons. They are **behind login** (require bearer token).

Source of truth: `agent/releases.json` from the configured CDN URL (`AGENT_RELEASES_MANIFEST_URL`).

- `GET /v1/agent/releases/latest`
  - query: `platform?=windows|macos`, `arch?=arm64|x86_64` (macOS only), `channel?=stable`
  - returns release metadata (download URLs, sha256, etc.)
- `GET /v1/agent/releases/:version`
  - query: `platform?=windows|macos`, `arch?=arm64|x86_64` (macOS only), `channel?=stable`
  - `version` is like `1.8.3` (no leading `v`)
- `GET /v1/agent/releases`
  - query: `platform?=windows|macos`, `arch?=arm64|x86_64` (macOS only), `channel?=stable`, `page_size?`, `cursor?`
  - returns a paginated list (newest versions first)
- `GET /v1/agent/downloads/latest`
  - query: `platform=windows|macos` (required), `arch?=arm64|x86_64` (required for macOS; defaults to `arm64`), `channel?=stable`
  - returns `302` redirect to the installer URL (future: signed URL)
- `GET /v1/agent/downloads/links`
  - query: `channel?=stable`
  - returns stable + latest download URLs for Windows + both macOS architectures
- `GET /v1/agent/downloads/:version`
  - query: `platform=windows|macos` (required), `arch?=arm64|x86_64` (required for macOS; defaults to `arm64`), `channel?=stable`
  - returns `302` redirect

## 4) UI implementation notes (recommended)

### Token storage

- Store `tokens.access_token` in memory (or secure storage) and send it as the bearer token.
- Use `refresh_token` to obtain new tokens with `/v1/auth/refresh`.

### Handling challenges

When `/v1/auth/login` returns `type=challenge`:

- render a UI for the specific challenge type
- call `/v1/auth/respond` with the `session` value

### Bootstrapping access (non-UI)

Provision partner access by inserting into Postgres table `partner_users`:

```sql
INSERT INTO partner_users (sub, role, partner_id, status)
VALUES ('<cognito_sub>', 'partner_admin', '<partner_id>', 'active')
ON CONFLICT (sub) DO UPDATE
SET role = EXCLUDED.role,
    partner_id = EXCLUDED.partner_id,
    status = EXCLUDED.status,
    updated_at = now();
```
