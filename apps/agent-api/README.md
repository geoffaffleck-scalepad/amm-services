# ScalePad Agent API

This repo contains a small API surface for the desktop agent, plus an ingestion pipeline that lands raw agent
uploads into S3 and processes them into Postgres (usage rollups + evidence).

At a high level:

- **API Gateway → Lambda** accepts agent requests.
- **SQS** buffers uploads.
- **Lambda** writes raw gzipped JSON payloads to **S3**.
- **ECS task** runs daily to ingest S3 payloads into **Postgres** tables.

## API Endpoints

### Enrollment tokens

These endpoints manage enrollment tokens used to register devices.

#### `POST /v1/enrollment-tokens`
Creates an enrollment token (used to register a device).

- Response: `201 Created`

#### `GET /v1/enrollment-tokens?tenant_id=...`
Lists active enrollment tokens for a tenant.

- Pagination (cursor-based):
  - query: `page_size` (default 50, max 200), `cursor` (opaque)
  - response: `{ data: [...], total_count: number, next_cursor: string|null }`

#### `GET /v1/enrollment-tokens/{token_id}`
Fetches token metadata by id (no query params).

#### `DELETE /v1/enrollment-tokens/{token_id}`
Revokes an enrollment token.

- Response: `204 No Content`

Implementation: `src/agent_api/handlers/enrollment_tokens.py`

### `POST /v1/devices/register`
Registers a device and returns a device token.

- Auth: `Authorization: Bearer <enrollment_token>`
- The request body may include a client/device identifier in `device_id`. If provided, we store it as
  `devices.client_device_id` (external ID) and return our own internal `device_id` (used for subsequent uploads).

Implementation: `src/agent_api/handlers/devices_register.py`

### `POST /v1/upload`
Generic agent upload endpoint (usage rollups + optional evidence streams).

- Auth: `Authorization: Bearer <device_token>`
- Required header: `Idempotency-Key: <unique-per-upload>`
- Required JSON body fields:
  - `schema_version`
  - `upload_id`
  - `device_id`
- Optional payload fields:
  - `app_rollups[]`, `web_rollups[]`
  - `device_information` (object)
  - `device_settings[]` (daily snapshots)
  - `user_settings[]` (daily snapshots)
  - `installed_software[]` (change events)

Implementation: `src/agent_api/handlers/upload.py`

### `POST /v1/installation-logs/presigned-url`
Return an presigned S3 URL so the agent post-install script can put logs directly into S3 

- Auth: `Authorization: Bearer <enrollment_token>`
- Required JSON body fields:
  - `device_name`
  - `username`
  - `file_name`

Implementation: `src/agent_api/handlers/installation_logs.py`


## Local Development

This repo includes a local stack for Postgres + S3/SQS (LocalStack) + the API service.

### Start services

```bash
docker compose up -d
```

- API listens on `http://localhost:8080`
- Postgres listens on `localhost:5433` (see `docker-compose.yml` for credentials)

### Postgres connection (local)

Defaults from `docker-compose.yml`:

- DB: `agent_usage`
- User: `agent_app`
- Password: `agent_password`
- Host/Port: `localhost:5433`

## Applying Database Migrations

Migrations live in `../agent-web-api/db/migrations/` and are plain SQL.

### Local (docker-compose)

The Postgres container mounts `../agent-web-api/db/migrations` into `/docker-entrypoint-initdb.d`, which means:

- Migrations run automatically **only on first database initialization** (empty data volume).
- Restarting the container does **not** re-run migrations if the database already exists.

#### Option A: Fresh local DB (destructive)

```bash
docker compose down -v
docker compose up -d db
```

This recreates the database and re-applies all migration files in `../agent-web-api/db/migrations/`.

#### Option B: Apply to an existing local DB (non-destructive)

```bash
docker exec -i agent-api-db psql -U agent_app -d agent_usage < ../agent-web-api/db/migrations/0002_evidence_tables.sql
```

Verify tables exist:

```bash
docker exec -it agent-api-db psql -U agent_app -d agent_usage -c "\\dt"
```

### Remote Postgres / RDS

Run the SQL file using `psql` from a host that can reach the database:

```bash
psql "host=<HOST> port=5432 dbname=<DBNAME> user=<USER> sslmode=require" -f ../agent-web-api/db/migrations/0002_evidence_tables.sql
```

## Ingestion Pipeline

### Raw upload landing (SQS → S3)

- `POST /v1/upload` enqueues the full payload to SQS.
- `src/agent_api/handlers/upload_to_s3.py` writes gzipped JSON objects into S3 with a key prefix like:
  - `ingest_date=YYYY-MM-DD/tenant_id=.../device_id=.../upload_id=....json.gz`

In AWS, the S3 bucket is named like `${project_name}-uploads-${environment}-${region}` (see Terraform in
`infra/terraform/modules/ingestion-api/stateful/s3_uploads`).

### Daily ingestion (S3 → Postgres)

`src/agent_api/ecs/upload_ingest.py` runs once per day and:

- loads all S3 objects for an `ingest_date` (defaults to “yesterday UTC”)
- writes usage rollups to:
  - `app_activity`
  - `web_activity`
- writes evidence streams (when the migration is applied) to:
  - `device_information` (latest-by-device snapshot; upserted by `updated_at_utc`)
  - `device_settings_daily` (upsert by `(device_id, day_local)`)
  - `user_settings_daily` (upsert by `(device_id, user_key, day_local)`)
  - `installed_software_events` (immutable events; idempotent insert by `id`)

If the evidence tables do not exist yet, the ingest worker will continue ingesting rollups and will skip evidence
until `../agent-web-api/db/migrations/0002_evidence_tables.sql` has been applied. If your environment installed evidence tables
before `ram_total_mb` was added to `device_information`, also apply
`../agent-web-api/db/migrations/0003_device_information_ram_total_mb.sql`.

## Usage Aggregates ("Gold Tables")

The daily ECS ingest task (`src/agent_api/ecs/upload_ingest.py`) writes device-level facts to:

- `app_activity`
- `web_activity`

It then refreshes API-serving daily aggregates for each affected `activity_date` via:

- `refresh_usage_daily(activity_date)` (SQL in `../agent-web-api/db/migrations/0005_usage_aggregates_departments.sql`)

These aggregates are designed to be queried by tenant/day and optionally by user or department without running
expensive `GROUP BY` queries on raw facts at request time:

- `usage_daily_app_tenant`, `usage_daily_app_department`, `usage_daily_app_user`
- `usage_daily_web_tenant`, `usage_daily_web_department`, `usage_daily_web_user`

### Department at time of activity

Department is evaluated **as-of the `activity_date`** and stamped into the aggregates during refresh using
effective-dated assignments:

- `user_department_assignments (tenant_id, user_key, department_id, effective_from, effective_to)`

`effective_from` / `effective_to` are `date`s and are compared directly to the agent-reported `day_local`
(`activity_date`) in the uploaded rollups.

## Dependency Notes

- `requirements.txt` is the full dependency set for the local API server + Lambda packaging.
- `requirements.ingest.txt` is intentionally minimal and is used by `Dockerfile.ingest` so the ECS ingest image
  only contains what the ingest worker needs (better cold start + SOCI effectiveness).
- `requirements.lambda.txt` is intentionally minimal and is used for the Lambda zip build so the deployed Lambda
  code package only contains what the handlers need.

## Building the Lambda zip (Terraform / local)

Terraform in `infra/terraform/environments/dev/ingestion-api` references `dist/agent_api.zip` for the Lambda code bundle. If you add or rename
handlers (for example `src/agent_api/handlers/upload.py`), rebuild the zip before running `terraform apply`,
otherwise Lambda may fail at runtime with an import error like:

- `Runtime.ImportModuleError: No module named 'agent_api.handlers.upload'`

Build a Linux/amd64-compatible zip (required for `psycopg2-binary`) with:

```bash
./scripts/build_lambda_zip.sh
```
