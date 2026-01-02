# Terraform Remote State (Bootstrap)

This Terraform root bootstraps the shared remote state backend for the monorepo:

- S3 bucket for Terraform state
- DynamoDB table for state locking

## One-time setup

From this directory:

```bash
terraform init
terraform apply
```

Outputs include the bucket name + lock table name. Those values must match the backend configuration in each environment root (e.g. `infra/terraform/environments/dev/web-api/backend.tf`).

## Notes

- This root typically starts with local state for the first apply (because the backend does not exist yet).
- After creation, other Terraform roots should use the S3 backend and migrate their state with `terraform init -migrate-state`.

