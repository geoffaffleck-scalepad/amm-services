# Terraform (ECS Fargate)

This folder provisions the webapp backend API on ECS Fargate behind an ALB.

Design intent:

- VPC/RDS are assumed to already exist (owned by ingestion infra).
- This stack provisions ECS + task roles + logs + ALB routing.
- The API reads the ingestion Postgres RDS directly; migrations are not managed here.

## Usage

1) Create a `terraform.tfvars` with required vars:

- `name_prefix`
- `vpc_id`
- `public_subnet_ids`
- `private_subnet_ids`
- `create_certificate` (default true) and `certificate_domain_name` (recommended), OR `certificate_arn`
- `container_image`
- `database_url_secret_arn`
- `create_cognito` (default true)

`database_url_secret_arn` can point at either:

- a Secrets Manager secret whose value is a `postgres://...` URL string, or
- the default AWS RDS-managed secret JSON (engine/host/username/password/dbname/port). The API will normalize this JSON into a URL at runtime.
- a credentials-only JSON secret (username/password only) if you also provide `db_host` + `db_name` (and optionally `db_port`) to Terraform so the task has enough info to build a connection string.

2) Apply:

```bash
terraform init
terraform plan
terraform apply
```

## Using an existing ALB

If you already have a shared ALB, set `existing_alb_listener_arn` and (optionally) `hostnames`.

## GitHub Actions OIDC (CI/CD)

This stack creates an IAM role for GitHub Actions and assumes the standard GitHub OIDC provider already exists in the AWS account:

- `arn:aws:iam::<account_id>:oidc-provider/token.actions.githubusercontent.com`

If your account already has this provider (common), no extra setup is needed. If you need to reference a different provider ARN, set `github_oidc_provider_arn`.

To allow multiple GitHub repositories to assume the deploy role, set `github_repos` (list of repo names under `github_owner`).

This role is intended to be the single CI/CD role for this repo’s deploy workflows (ECR push + ECS deploy, Lambda code updates from S3, and EventBridge Scheduler task-definition pinning).

If you also use this role from `scalepad-app` to deploy a static web build to S3/CloudFront, set:

- `deploy_web_s3_bucket_names`
- `deploy_web_cloudfront_distribution_ids`

## Cognito

By default this stack provisions a Cognito user pool and app client and wires the API env vars:

- `COGNITO_ISSUER`
- `COGNITO_AUDIENCE`
- `PAGINATION_CURSOR_SECRET` (required for opaque cursor pagination; configure via `pagination_cursor_secret_arn` and ensure it is at least 16 chars)

Outputs include `cognito_user_pool_id`, `cognito_app_client_id`, `cognito_issuer`, and `cognito_audience`.

If you want to use an existing Cognito user pool/client instead, set:

- `create_cognito = false`
- `cognito_issuer`
- `cognito_audience`

## Agent downloads (manifest-backed)

The API’s “Download Agent” endpoints (`/v1/agent/*`) are backed by a JSON manifest fetched at runtime.

Terraform variables:

- `agent_releases_manifest_url` → `AGENT_RELEASES_MANIFEST_URL` (required to enable the feature)
- `agent_releases_cache_ttl_ms` → `AGENT_RELEASES_CACHE_TTL_MS` (optional; defaults to 60000)

Important: the API currently fetches the manifest using an **unsigned** HTTP GET. If you point it at an S3 URL, the object must be publicly readable, or you must front it with a public CDN URL (e.g. CloudFront) that can read from a private bucket.

## ACM Certificate (HTTPS)

This stack terminates TLS at the ALB. You can either:

1) Let Terraform create an ACM certificate:
   - Set `certificate_domain_name`
   - Optionally set `route53_zone_id` so Terraform can create DNS validation records and (optionally) wait for validation.

2) Provide an existing ACM certificate:
   - Set `create_certificate = false`
   - Set `certificate_arn`

## Dev without a domain (HTTP only)

ACM cannot create a “self-signed certificate without a domain” for an ALB HTTPS listener.
If you do not have a domain yet (common for dev), the simplest approach is:

- `enable_https_listener = false` (default)
- `enable_http_listener = true` (default)

Then, when you put API Gateway in front, API Gateway’s own domain (AWS-managed TLS) handles HTTPS and the ALB can remain HTTP-only inside your AWS network.

Note: if you serve a browser UI over HTTPS (e.g. CloudFront), the UI cannot call an `http://...` ALB URL directly; browsers block it as mixed-content. In that case, use API Gateway/CloudFront (HTTPS) as the public API base URL, or enable the ALB HTTPS listener with a real ACM certificate + domain.

If you use the “same CloudFront distribution” approach (UI and API on the same host):

- Add the ALB as a CloudFront origin and route `/v1/*` to it.
- Keep this module’s `hostnames` empty unless you intend to forward the viewer `Host` header to the ALB and allow that host value.

Outputs include:

- `certificate_arn`
- `certificate_validation_dns_records` (useful if you validate manually outside Route53)
