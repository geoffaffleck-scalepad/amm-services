# Terraform (Centralized)

This monorepo centralizes Terraform under environment + service roots:

```
infra/terraform/environments/<env>/
  web-api/
  ingestion-api/

infra/terraform/modules/
  web-api/
    stateful/
    stateless/
  ingestion-api/
    stateful/
    stateless/
```

Notes:

- Each `<env>/<service>` folder is a Terraform root (run `terraform init/plan/apply` from there).
- Modules are environment-agnostic and live under `infra/terraform/modules/**` (even when only one service uses them today).
- “Stateful” vs “stateless” is separated at the module layer:
  - `web-api`: `modules/web-api/stateful` (ACM/Cognito) + `modules/web-api/stateless` (ECS/ALB/IAM).
  - `ingestion-api`: `modules/ingestion-api/stateful/*` (RDS/S3/SQS/ECR) + `modules/ingestion-api/stateless/*` (Lambda/API Gateway/ECS tasks).

## Remote state (S3)

This repo uses an S3 backend with DynamoDB state locking.

1) Bootstrap the backend (one-time):

- `infra/terraform/bootstrap/remote-state`

2) Migrate an environment root to remote state:

From an env root (example: dev web-api):

```bash
terraform init -migrate-state
```

If you’re migrating from a different bucket/key or need to override settings, use `-reconfigure` and pass backend config flags.
