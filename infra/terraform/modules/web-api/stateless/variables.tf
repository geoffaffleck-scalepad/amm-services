# This module is the deployable, stateless runtime (ECS/ALB/IAM) for the web API.
# Variables are duplicated from the environment root for explicit module interfaces.

variable "aws_region" {
  type        = string
  description = "AWS region to deploy into."
  default     = "us-east-2"
}

variable "aws_account_id" {
  type        = string
  description = "AWS account ID Terraform must run against (guardrail)."
  default     = "851307004142"
}

variable "aws_assume_role_arn" {
  type        = string
  description = "Optional role ARN to assume for all AWS operations (helps when your default credentials are in a different account)."
  default     = ""
}

variable "github_owner" {
  type        = string
  description = "GitHub organization/user that owns the repo for GitHub Actions OIDC."
  default     = "Caspira"
}

variable "github_repo" {
  type        = string
  description = "GitHub repo name for GitHub Actions OIDC (deprecated; prefer github_repos)."
  default     = "scalepad-agent-services"
}

variable "github_repos" {
  type        = list(string)
  description = "GitHub repo names allowed to assume the GitHub Actions deploy role via OIDC. If empty, defaults to [github_repo]."
  default     = []
}

variable "github_repo_branches" {
  type        = map(list(string))
  description = "Optional per-repo branch allowlist for OIDC `sub` claims. Keys are repo names under github_owner. Values are branch patterns (StringLike), e.g. { my-repo = [\"main\", \"release/*\"] }. If a repo is not present (or its list is empty), github_branches is used."
  default     = {}
}

variable "github_branch" {
  type        = string
  description = "Legacy single branch allowed to assume the GitHub Actions deploy role (kept for compatibility). Prefer github_branches."
  default     = "main"
}

variable "github_branches" {
  type        = list(string)
  description = "Branches allowed to assume the GitHub Actions deploy role."
  default     = ["main", "staging", "dev"]
}

variable "github_oidc_provider_arn" {
  type        = string
  description = "Optional existing GitHub Actions OIDC provider ARN. If empty, this module will assume the standard ARN exists in the account."
  default     = ""
}

variable "create_github_oidc_provider" {
  type        = bool
  description = "Whether to create the GitHub Actions OIDC provider (iam::oidc-provider/token.actions.githubusercontent.com) in this AWS account. Set true only if it does not already exist."
  default     = false
}

variable "github_actions_role_name" {
  type        = string
  description = "IAM role name assumed by GitHub Actions via OIDC."
  default     = "scalepad-agent-github-actions-deploy"
}

variable "deploy_web_s3_bucket_names" {
  type        = list(string)
  description = "S3 bucket names that CI is allowed to deploy static web assets to (used by scalepad-app). If empty, no S3 deploy permissions are granted."
  default     = []
}

variable "deploy_web_cloudfront_distribution_ids" {
  type        = list(string)
  description = "CloudFront distribution IDs that CI is allowed to invalidate (used by scalepad-app). If empty, no CloudFront permissions are granted."
  default     = []
}

variable "agent_downloads_s3_bucket_names" {
  type        = list(string)
  description = "S3 bucket names that CI is allowed to upload agent installers/artifacts to under the `agent/` prefix (e.g. scalepad-agent-downloads). If empty, no agent-download upload permissions are granted."
  default     = []
}

variable "ecr_repository_name" {
  type        = string
  description = "ECR repository name (not full URI) used by CI/CD."
  default     = "scalepad-agent-api-upload-ingest"
}

variable "name_prefix" {
  type        = string
  description = "Prefix for created AWS resources."
}

variable "vpc_id" {
  type        = string
  description = "Existing VPC ID."
}

variable "public_subnet_ids" {
  type        = list(string)
  description = "Public subnets for ALB."
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Private subnets for ECS tasks."
}

variable "allowed_ingress_cidrs" {
  type        = list(string)
  description = "CIDRs allowed to reach the public ALB."
  default     = ["0.0.0.0/0"]
}

variable "enable_http_listener" {
  type        = bool
  description = "Whether to create an HTTP (port 80) ALB listener when this module creates the ALB."
  default     = true
}

variable "enable_https_listener" {
  type        = bool
  description = "Whether to create an HTTPS (port 443) ALB listener when this module creates the ALB. Requires an ACM certificate."
  default     = false
}

variable "existing_alb_listener_arn" {
  type        = string
  description = "If set, use an existing ALB HTTPS listener ARN and create a target group + listener rule only."
  default     = ""
}

variable "existing_alb_security_group_id" {
  type        = string
  description = "When using an existing ALB listener, provide the ALB security group ID so the ECS service SG can allow inbound from it."
  default     = ""
}

variable "hostnames" {
  type        = list(string)
  description = "Optional hostnames for listener rule (Host header). If empty, route all traffic to this service."
  default     = []
}

variable "certificate_arn" {
  type        = string
  description = "ACM certificate ARN for HTTPS listener (resolved by the stateful module)."
  default     = ""
}

variable "cognito_issuer" {
  type        = string
  description = "Cognito issuer URL used for JWT verification."
  default     = ""
}

variable "cognito_audience" {
  type        = string
  description = "Cognito audience/client ID used for JWT verification."
  default     = ""
}

variable "container_image" {
  type        = string
  description = "Optional full container image URI override (e.g., an ECR URI). If empty, container_image_tag + ecr_repository_name is used."
  default     = ""
}

variable "container_image_tag" {
  type        = string
  description = "ECR image tag to deploy when container_image is not set (e.g., main, dev, main-soci-latest)."
  default     = "main"
}

variable "desired_count" {
  type        = number
  description = "Desired ECS task count."
  default     = 2
}

variable "container_port" {
  type        = number
  description = "Port the API container listens on (and the ALB target group forwards to)."
  default     = 3000
}

variable "ecs_assign_public_ip" {
  type        = bool
  description = "Whether ECS tasks should be assigned a public IP."
  default     = false
}

variable "cpu" {
  type        = number
  description = "Fargate CPU units."
  default     = 256
}

variable "memory" {
  type        = number
  description = "Fargate memory (MiB)."
  default     = 512
}

variable "log_retention_days" {
  type        = number
  description = "CloudWatch log retention days."
  default     = 14
}

variable "health_check_grace_period_seconds" {
  type        = number
  description = "ECS service health check grace period (seconds) to allow the container to start before ALB health checks count against it."
  default     = 60
}

variable "database_url_secret_arn" {
  type        = string
  description = "Secrets Manager ARN for DATABASE_URL (required)."
}

variable "pagination_cursor_secret_arn" {
  type        = string
  description = "Secrets Manager ARN for PAGINATION_CURSOR_SECRET (min 16 chars) used to generate opaque pagination cursors."
  default     = ""
}

variable "database_ssl" {
  type        = bool
  description = "Whether the DB connection requires SSL."
  default     = true
}

variable "db_host" {
  type        = string
  description = "Optional DB host override (serves as alternative to DATABASE_URL)."
  default     = ""
}

variable "db_name" {
  type        = string
  description = "Optional DB name override."
  default     = ""
}

variable "db_port" {
  type        = number
  description = "Optional DB port override."
  default     = 0
}

variable "privacy_min_group_threshold" {
  type        = number
  description = "Minimum contributor count before serving group-level metrics."
  default     = 5
}

variable "ingestion_api_base_url" {
  type        = string
  description = "Base URL for the ingestion API (token proxy)."
}

variable "agent_releases_manifest_url" {
  type        = string
  description = "Optional URL to agent releases manifest JSON."
  default     = ""
}

variable "agent_releases_cache_ttl_ms" {
  type        = number
  description = "Cache TTL for the agent releases manifest fetch."
  default     = 3600000
}

variable "agent_download_base_url" {
  type        = string
  description = "Optional base URL override for agent binary downloads."
  default     = ""
}
