# CI/CD (GitHub Actions)

This repo includes a GitHub Actions workflow that:

1) Builds a minified Docker image (multi-stage build + `npm prune --omit=dev`).
2) Pushes the image to ECR:
   - `851307004142.dkr.ecr.us-east-2.amazonaws.com/scalepad-agent-api-upload-ingest:<env>` (e.g., `main`, `dev`)
   - `...:<env>-<sha7>`
3) Creates and pushes a **SOCI index manifest v2** image index tag via `soci convert`:
   - `...:<env>-soci-<sha7>`
   - `...:<env>-soci-latest`
4) Registers a new ECS task definition revision pointing at the new SOCI-tagged image and updates the ECS service.

## Required GitHub secrets

- `AWS_OIDC_ROLE_ARN`: IAM role ARN configured for GitHub OIDC (preferred).
- `AWS_ROLE_TO_ASSUME`: Supported fallback secret name.
- `ECS_CLUSTER`: Optional. ECS cluster name or ARN. Defaults to `${PROJECT_NAME}-cluster` (currently `scalepad-agent-cluster`).
- `ECS_SERVICE`: Optional. ECS service name or ARN. Defaults to `${PROJECT_NAME}-svc` (currently `scalepad-agent-svc`).
- `ECS_TASK_FAMILY`: Optional task definition family name (defaults to `scalepad-agent-task`).

## Notes

- Terraform output `github_actions_role_arn` provides the recommended value for `AWS_ROLE_TO_ASSUME`.
- SOCI indexing uses `nerdctl` + `soci` and requires `sudo` on the GitHub runner.
- The workflow deploys the `<env>-soci-<sha7>` image tag so ECS/Fargate can take advantage of lazy loading.
- If the SOCI step fails due to upstream tooling changes, you can temporarily disable it and still deploy; ECS will still pull full layers.
