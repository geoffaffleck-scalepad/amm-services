# Scalepad Agent Services

Backend services for Scalepad’s agent telemetry pipeline and the webapp backend API.

This is a monorepo containing:

- `apps/agent-api` — **Python/FastAPI** “agent ingestion API” + ingestion pipeline components (Lambda handlers + a daily ECS ingest task).
- `apps/agent-web-api` — **NestJS** REST API intended to serve the Scalepad web UI (reads from the shared ingestion Postgres RDS).
- `packages/contracts` — cross-service contracts (notably the minimum DB schema the web API expects).
- `infra/terraform` — Terraform roots + reusable modules for deploying both services.

If you only need one service, each app has its own README:

- `apps/agent-api/README.md`
- `apps/agent-web-api/README.md`

## Architecture (high level)

### 1) Agent ingestion (“Agent API”)

The desktop agent talks to an API Gateway → Lambda surface:

- `POST /v1/enrollment-tokens` (manage enrollment tokens)
- `POST /v1/devices/register` (register device, mint device token)
- `POST /v1/upload` (upload usage rollups + optional evidence)

Uploads are buffered and processed asynchronously:

1) `POST /v1/upload` enqueues the payload to SQS.
2) A Lambda (`upload_to_s3`) writes gzipped JSON objects into S3.
3) A scheduled ECS task (`agent_api.ecs.upload_ingest`) ingests S3 objects into Postgres tables (rollups + evidence streams) and refreshes serving-layer aggregates.

Details and endpoint notes live in `apps/agent-api/README.md`.

### 2) Webapp backend API (“Web API”)

The web API is a NestJS service that:

- Validates Cognito JWTs (JWKS).
- Authorizes requests by mapping the caller’s Cognito `sub` to a `partner_users` row in Postgres.
- Reads reporting data from *precomputed serving tables* (avoids expensive request-time `GROUP BY` over raw facts).
- Writes org metadata tables (`partners`, `tenants`, `departments`, `users`) in the shared DB.
- Proxies enrollment token operations to the ingestion API server-to-server.

The endpoint inventory (source-of-truth for UI development) is:

- `apps/agent-web-api/docs/endpoints.md`

The minimum DB schema contract is:

- `packages/contracts/db-contract.md` (also mirrored at `apps/agent-web-api/docs/db-contract.md`)

## Repo layout

```text
apps/
  agent-api/              # Python FastAPI local server + Lambda + ingest worker
  agent-web-api/          # NestJS REST API for the web UI

packages/
  contracts/              # Shared contracts (DB contract)

infra/
  terraform/
    bootstrap/remote-state/          # One-time S3+DDB backend bootstrap
    environments/<env>/             # Terraform roots (init/plan/apply here)
      dev/
        ingestion-api/              # RDS/S3/SQS/ECR + Lambda/API Gateway + ECS ingest
        web-api/                    # ECS/ALB + IAM + (optional) Cognito + (optional) ACM
    modules/                        # Reusable modules (stateful/stateless split)
```

## Local development

Prereqs:

- Docker (Docker Desktop)
- Optional (only if running outside Docker):
  - Python `3.12`+ (agent API tooling uses `uv`, `ruff`, `ty`)
  - Node `20`+ (web API)

### Quickstart: run the full local stack

This root `docker-compose.yml` runs everything needed for local development:

```bash
docker compose up --build
```

Services and default ports:

- Postgres: `localhost:5433` (database `agent_usage`)
- LocalStack (S3/SQS): `localhost:4567` (maps to container `4566`)
- Agent API (local FastAPI wrapper around Lambda handlers): `http://localhost:8080`
- Web API (NestJS): `http://localhost:${WEB_API_HOST_PORT:-3100}`

Notes:

- Postgres migrations are mounted from `apps/agent-api/db/migrations` and run **only on first DB initialization** (empty Docker volume).
  - To reset locally (destructive): `docker compose down -v`
- LocalStack init scripts are mounted from `apps/agent-api/infra/localstack` to create the local SQS queue + S3 bucket.

### Run only one API

Run only the web API (still brings up `db` due to `depends_on`):

```bash
docker compose up --build web-api
```

Note: the web API requires `PAGINATION_CURSOR_SECRET` (opaque cursor pagination). The root `docker-compose.yml` provides a dev-only default, or you can override it:

```bash
PAGINATION_CURSOR_SECRET='dev-only-change-me-please' docker compose up --build web-api
```

To point the web API at **AWS RDS** instead of the local `db` container, pass an env-file and (optionally) skip dependencies:

```bash
# apps/agent-web-api/.env should define at least: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, DATABASE_SSL
# You should also set: PAGINATION_CURSOR_SECRET, COGNITO_ISSUER, COGNITO_AUDIENCE
# If you want agent download endpoints to work, set: AGENT_RELEASES_MANIFEST_URL (optional: AGENT_RELEASES_CACHE_TTL_MS)
docker compose --env-file apps/agent-web-api/.env up --build --no-deps web-api
```

Run only the ingestion API + local upload worker:

```bash
docker compose up --build agent-api upload-worker
```

### Service-specific local dev (optional)

- Web API (Docker, env-file based): `apps/agent-web-api/docker-compose.yml`
- Web API (Node directly): see `apps/agent-web-api/README.md`
- Agent API (Docker): `apps/agent-api/docker-compose.yml`

## Testing and linting

### `apps/agent-web-api` (NestJS)

From `apps/agent-web-api/`:

```bash
npm test
npm run lint
```

### `apps/agent-api` (Python)

The GitHub workflow uses `uv` + `ruff` + `ty`:

From `apps/agent-api/`:

```bash
uv sync --dev
uv run ruff check src
uv run ty check
```

## Terraform & deployment

Terraform is centralized under `infra/terraform/`:

- High-level Terraform layout: `infra/terraform/README.md`
- Ingestion API (RDS/S3/SQS/Lambda/ECS ingest) root: `infra/terraform/environments/dev/ingestion-api/`
- Web API (ECS/ALB) root docs: `infra/terraform/environments/dev/web-api/README.md`
- Remote state bootstrap (S3 + DynamoDB locks): `infra/terraform/bootstrap/remote-state/README.md`

Important operational notes (as implemented):

- Each folder under `infra/terraform/environments/<env>/<service>/` is a Terraform root; run `terraform init/plan/apply` from that directory.
- The `dev` ingestion root uses `dev.auto.tfvars` for Cognito JWT authorizer defaults on the enrollment-token routes (see `infra/terraform/environments/dev/ingestion-api/dev.auto.tfvars`).
- Ingestion API Lambda code is deployed out-of-band via S3 artifacts (`apps/agent-api/dist/agent_api.zip`) and `aws lambda update-function-code`.
  - Local build helper: `apps/agent-api/scripts/build_lambda_zip.sh`
- The web API container listens on `PORT` (default `3100`). Some AWS deployments pin a different `container_port` in Terraform (see `infra/terraform/environments/dev/web-api/terraform.tfvars`), so ensure your ECS task env matches what the service listens on.

## CI/CD (GitHub Actions)

Workflows live in `.github/workflows/`:

- `agent-api-lambda-deploy.yml` — builds `dist/agent_api.zip`, uploads to the Terraform-managed artifacts bucket, and updates the ingestion Lambdas.
- `agent-api-upload-ingest-deploy.yml` — builds/pushes the daily ingest ECS image and updates the EventBridge Scheduler target to the latest task definition.
- `agent-web-api-deploy.yml` — builds/pushes the web API image and updates the ECS service task definition.

All workflows are written to support both “repo at root” and “repo nested under `scalepad-agent-services/`” checkouts (see “Resolve monorepo paths” steps).

## Where to look next

- Web API endpoint inventory and UI cookbook: `apps/agent-web-api/docs/endpoints.md`
- Web API DB contract: `packages/contracts/db-contract.md`
- Agent API ingestion pipeline details: `apps/agent-api/README.md`
- Terraform layouts and env roots: `infra/terraform/README.md`
