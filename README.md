# Scalepad Agent Services (Monorepo)

This repo consolidates:

- `apps/agent-api` (Python/FastAPI ingestion API + local upload worker)
- `apps/agent-web-api` (NestJS API intended to serve the web app)

It is intentionally scoped to backend services only (desktop agent + web UI remain separate for now).

## Local dev (single docker compose)

### Start everything

```bash
docker compose up --build
```

Services:

- Postgres: `localhost:5433` (database `agent_usage`)
- LocalStack: `localhost:4567` (edge port → container 4566)
- Agent API: `http://localhost:8080`
- Web API: `http://localhost:${WEB_API_HOST_PORT:-3100}`

If you need non-default Web API settings (Cognito, DB, ingestion base URL), either:

- edit the `web-api.environment` block in `docker-compose.yml`, or
- add a local `docker-compose.override.yml` with your overrides.

### Run only one API (and its dependencies)

Start only the web API (still brings up `db` because of `depends_on`):

```bash
docker compose up --build web-api
```

Start only the agent API + worker:

```bash
docker compose up --build agent-api upload-worker
```

## Notes

- Postgres migrations are mounted from `apps/agent-api/db/migrations` and apply only on first DB initialization.
- LocalStack init scripts are mounted from `apps/agent-api/infra/localstack` to create the SQS queue and S3 bucket used by the local usage pipeline.
