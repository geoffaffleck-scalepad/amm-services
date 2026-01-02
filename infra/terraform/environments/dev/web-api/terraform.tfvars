# Dev defaults for the default VPC (us-east-2).
#
# Notes:
# - Subnet classification (public vs private) is not provided here; for the default
#   VPC these are typically public subnets. We set `ecs_assign_public_ip=true`
#   to ensure tasks can pull images from ECR without NAT or VPC endpoints.

name_prefix = "scalepad-agent"

aws_region     = "us-east-2"
aws_account_id = "851307004142"
vpc_id         = "vpc-04b41a4fe31dcd755"

public_subnet_ids = [
  "subnet-0a2d50390e0274348",
  "subnet-0c4c350cb26deeda8",
  "subnet-0e1bd3ed83313c69e",
]

# Until we have dedicated private subnets, reuse the same subnets for ECS tasks.
private_subnet_ids = [
  "subnet-0a2d50390e0274348",
  "subnet-0c4c350cb26deeda8",
  "subnet-0e1bd3ed83313c69e",
]

database_url_secret_arn = "arn:aws:secretsmanager:us-east-2:851307004142:secret:rds!db-9b798496-4085-4e61-a2b1-23a628dc05bc-mDrJBM"

# DB connection (non-secret). Used when DATABASE_URL secret only contains credentials.
db_host = "scalepad-agent-dev.cpmisqauicg4.us-east-2.rds.amazonaws.com"
db_name = "agent_usage"
db_port = 5432

# Dev: ALB HTTP only (API Gateway will terminate TLS).
enable_http_listener  = true
enable_https_listener = false

# Dev: generate a self-signed certificate in ACM for future HTTPS usage (not
# attached to the ALB while enable_https_listener=false).
create_self_signed_certificate      = true
self_signed_certificate_common_name = "localhost"

# Dev: allow tasks internet egress in default/public subnets.
ecs_assign_public_ip = true

# Optional tweaks
desired_count = 1

# Container port for the API task/target group.
# Keep at 3000 to match the existing dev deployment; local dev uses 3100 by default.
container_port = 3000

# Deploy a known-good tag by default. CI/CD will update the task definition to a
# versioned SOCI tag on each deploy.
container_image_tag = "main"

# CI/CD defaults
ecr_repository_name      = "scalepad-agent-api-upload-ingest"
github_owner             = "Caspira"
github_repo              = "scalepad-agent-services"
github_branches          = ["main", "staging", "dev"]
github_actions_role_name = "scalepad-agent-github-actions-deploy"

# Agent downloads (manifest-backed)
agent_releases_manifest_url = "https://d3udub881p1r5.cloudfront.net/agent/releases.json"
