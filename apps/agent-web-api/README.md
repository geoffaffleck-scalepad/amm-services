# scalepad-agent-web-api

NestJS REST API intended to serve the webapp UI. It:

- Reads directly from the ingestion Postgres RDS (shared database).
- Implements Partners/Tenants/Departments management.
- Implements directory + settings read APIs.
- Implements reporting APIs backed by serving-layer aggregate tables (no user-level usage rows).
- Proxies enrollment token operations to the ingestion API server-to-server.

## Quickstart (local)

### Option A: Docker (recommended)

This runs the API in Docker **and connects to your existing local Postgres** (host: `localhost:5433`).

1) Create a docker env file:

```bash
cp .env.docker.local.example .env.docker
```

Fill in:

- DB connection (recommended; no URL-encoding required):
  - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- To use AWS RDS instead, copy `cp .env.docker.aws.example .env.docker` and set the password.
- `COGNITO_ISSUER`
- `COGNITO_AUDIENCE` (Cognito App Client ID)
- Optional for LocalStack/contract tests:
  - `COGNITO_ENDPOINT` (e.g. `http://localhost:4566`)

2) Start services:

```bash
docker compose up --build
```

If port `3100` is already in use, override the host port:

```bash
API_HOST_PORT=3101 docker compose up --build
```

3) Verify:

```bash
curl -sS http://localhost:3100/healthz
curl -sS http://localhost:3100/docs-json | jq '.openapi'
```

If you started with `API_HOST_PORT=3101`, use `http://localhost:3101/...` instead.

Notes:

- If you need a minimal schema for local dev, use `docker/db/01_schema.sql` (and optional seed data in `docker/db/02_seed.sql`) against your local Postgres.
- To call protected endpoints, your Cognito user’s `sub` must exist in local `partner_users` (see `docs/endpoints.md`).

### Option B: Node (no Docker)

Prereqs: Node 20+, npm/pnpm/yarn, access to a Postgres instance with the expected schema.

1) Install deps

```bash
npm install
```

2) Configure environment

```bash
cp .env.example .env
```

3) Run

```bash
npm run start:dev
```

OpenAPI docs: `GET /docs`

## Smoke test (deployed)

After Terraform apply, fetch the ALB DNS from outputs and hit:

```bash
curl -sS "http://<alb_dns_name>/healthz"
curl -sS -I "http://<alb_dns_name>/docs"
```

Important for browser clients:

- If your UI is served over HTTPS (e.g. CloudFront), the browser will block calls to an `http://...` API URL as **mixed-content**.
- This repo’s dev Terraform defaults to an **HTTP-only** ALB (see `infra/terraform/environments/dev/web-api/terraform.tfvars`). For browser access you must either:
  - Put an HTTPS edge in front (API Gateway or CloudFront) and use its `https://...` URL, or
  - Enable an ALB HTTPS listener with an ACM certificate + custom domain and use that domain in the webapp.

Recommended: same-origin `/v1/*` via CloudFront

- In the CloudFront distribution that serves the UI, add the API ALB as a **custom origin** and route `/v1/*` to it.
- CloudFront terminates TLS to the browser; CloudFront → ALB can stay HTTP.
- Suggested behavior settings:
  - Path pattern: `/v1/*`
  - Origin: `<alb_dns_name>`
  - Viewer protocol policy: Redirect HTTP to HTTPS
  - Allowed HTTP methods: `GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE`
  - Cache policy: `CachingDisabled` (or TTLs all `0`)
  - Origin request policy: `AllViewerExceptHostHeader` (ensures auth headers/query strings are forwarded without breaking origin Host)
- With this in place, the webapp should call the API with a relative URL like `/v1/auth/login` (no mixed-content, and typically no CORS issues).

Most `/v1/**` endpoints require a Cognito JWT. For dev, the Terraform-managed
app client allows `USER_PASSWORD_AUTH` so you can get a token via AWS CLI:

```bash
AWS_REGION=us-east-2
POOL_ID="<terraform_output:cognito_user_pool_id>"
CLIENT_ID="<terraform_output:cognito_app_client_id>"

COGNITO_USERNAME="you@example.com"
PASSWORD="A-Strong-Dev-Password-123!"

aws cognito-idp admin-create-user \
  --region "$AWS_REGION" \
  --user-pool-id "$POOL_ID" \
  --username "$COGNITO_USERNAME" \
  --user-attributes Name=email,Value="$COGNITO_USERNAME" Name=email_verified,Value=true \
  --temporary-password "$PASSWORD" >/dev/null

aws cognito-idp admin-set-user-password \
  --region "$AWS_REGION" \
  --user-pool-id "$POOL_ID" \
  --username "$COGNITO_USERNAME" \
  --password "$PASSWORD" \
  --permanent >/dev/null

aws cognito-idp admin-add-user-to-group \
  --region "$AWS_REGION" \
  --user-pool-id "$POOL_ID" \
  --username "$COGNITO_USERNAME" \
  --group-name partner_editor >/dev/null

ID_TOKEN="$(aws cognito-idp initiate-auth \
  --region "$AWS_REGION" \
  --client-id "$CLIENT_ID" \
  --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters USERNAME="$COGNITO_USERNAME",PASSWORD="$PASSWORD" \
  --query 'AuthenticationResult.IdToken' \
  --output text)"

curl -sS -H "Authorization: Bearer ${ID_TOKEN}" \
  "http://<alb_dns_name>/v1/application-catalog?limit=1"
```

Note: authorization scope is DB-derived from `partner_users` using the Cognito
`sub`, so the token must map to a `partner_users` row for non-trivial endpoints.

## Notes

- Database migrations are managed via TypeORM and sourced from `db/migrations` (SQL).
- Authentication is Cognito JWT validation via JWKS; authorization and partner scope are DB-derived from `partner_users` using the Cognito `sub`.

## Deployment

- Terraform: `infra/terraform/environments/dev/web-api/README.md`
- CI/CD (GitHub Actions): `docs/ci-cd.md`
