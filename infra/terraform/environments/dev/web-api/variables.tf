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

variable "aws_profile" {
  type        = string
  description = "AWS CLI profile to use for Terraform AWS provider."
  default     = ""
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
  default     = ["scalepad-agent-services", "scalepad-app", "scalepad-agent"]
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

variable "github_repo_branches" {
  type        = map(list(string))
  description = "Optional per-repo branch allowlist for OIDC `sub` claims. Keys are repo names under github_owner. Values are branch patterns (StringLike)."
  default     = {}
}

variable "github_oidc_provider_arn" {
  type        = string
  description = "Optional existing GitHub Actions OIDC provider ARN. If empty, this module will assume the standard ARN exists in the account."
  default     = ""
}

variable "create_github_oidc_provider" {
  type        = bool
  description = "Whether to create the GitHub Actions OIDC provider in this AWS account (set true only if it does not already exist)."
  default     = true
}

variable "deploy_web_s3_bucket_names" {
  type        = list(string)
  description = "S3 bucket names that CI is allowed to deploy static web assets to (used by scalepad-app)."
  default     = []
}

variable "deploy_web_cloudfront_distribution_ids" {
  type        = list(string)
  description = "CloudFront distribution IDs that CI is allowed to invalidate (used by scalepad-app)."
  default     = []
}

variable "agent_downloads_s3_bucket_names" {
  type        = list(string)
  description = "S3 bucket names that CI is allowed to upload agent installers/artifacts to under the `agent/` prefix."
  default     = []
}

variable "github_actions_role_name" {
  type        = string
  description = "IAM role name assumed by GitHub Actions via OIDC."
  default     = "scalepad-agent-github-actions-deploy"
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

variable "certificate_arn" {
  type        = string
  description = "ACM certificate ARN for HTTPS listener."
  default     = ""
  validation {
    condition = (
      var.existing_alb_listener_arn != "" ||
      !var.enable_https_listener ||
      var.create_certificate ||
      length(var.certificate_arn) > 0
    )
    error_message = "When enable_https_listener=true (and creating the ALB listener), either create_certificate=true or certificate_arn must be set."
  }
}

variable "create_self_signed_certificate" {
  type        = bool
  description = "Whether to generate a self-signed certificate (via TLS provider) and import it into ACM. Useful for dev before a real domain/cert exists."
  default     = false
  validation {
    condition     = !(var.create_self_signed_certificate && var.create_certificate)
    error_message = "Only one certificate mode may be enabled: create_certificate (DNS validated) OR create_self_signed_certificate (imported)."
  }
}

variable "self_signed_certificate_common_name" {
  type        = string
  description = "Common Name (CN) for the generated self-signed certificate. Use 'localhost' for dev."
  default     = "localhost"
}

variable "self_signed_certificate_subject_alternative_names" {
  type        = list(string)
  description = "Optional SANs for the self-signed certificate."
  default     = []
}

variable "self_signed_certificate_validity_hours" {
  type        = number
  description = "Validity period (hours) for the self-signed certificate."
  default     = 8760 # ~365 days
}

variable "enable_http_listener" {
  type        = bool
  description = "Whether to create an HTTP (port 80) ALB listener when this module creates the ALB."
  default     = true
  validation {
    condition     = var.enable_http_listener || var.enable_https_listener || var.existing_alb_listener_arn != ""
    error_message = "At least one listener must be enabled (enable_http_listener or enable_https_listener) unless existing_alb_listener_arn is set."
  }
}

variable "enable_https_listener" {
  type        = bool
  description = "Whether to create an HTTPS (port 443) ALB listener when this module creates the ALB. Requires an ACM certificate."
  default     = false
}

variable "create_certificate" {
  type        = bool
  description = "Whether to create an ACM certificate for the HTTPS listener (DNS validation)."
  default     = false
}

variable "certificate_domain_name" {
  type        = string
  description = "Primary domain name for the ACM certificate (e.g., api.example.com). Required when create_certificate=true."
  default     = ""
  validation {
    condition     = !var.create_certificate || !var.enable_https_listener || var.existing_alb_listener_arn != "" || length(var.certificate_domain_name) > 0
    error_message = "certificate_domain_name must be set when create_certificate=true and enable_https_listener=true (and creating the ALB listener)."
  }
}

variable "certificate_subject_alternative_names" {
  type        = list(string)
  description = "Optional SANs for the ACM certificate."
  default     = []
}

variable "route53_zone_id" {
  type        = string
  description = "Optional Route53 hosted zone ID for DNS validation. If empty, Terraform will create the certificate but not validate it."
  default     = ""
}

variable "certificate_wait_for_validation" {
  type        = bool
  description = "Whether to wait for ACM certificate validation to complete (requires route53_zone_id)."
  default     = true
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

  validation {
    condition     = var.existing_alb_listener_arn == "" || length(var.existing_alb_security_group_id) > 0
    error_message = "When existing_alb_listener_arn is set, existing_alb_security_group_id must also be set."
  }
}

variable "hostnames" {
  type        = list(string)
  description = "Optional hostnames for listener rule (Host header). If empty, route all traffic to this service."
  default     = []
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
  description = "Whether ECS tasks should be assigned a public IP (useful for dev/default VPC subnets without NAT/VPC endpoints)."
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
  description = "CloudWatch log retention."
  default     = 30
}

variable "database_url_secret_arn" {
  type        = string
  description = "Secrets Manager secret ARN containing either a DATABASE_URL string, or an AWS RDS-managed JSON secret (engine/host/username/password/dbname/port)."
}

variable "pagination_cursor_secret_arn" {
  type        = string
  description = "Secrets Manager secret ARN containing the PAGINATION_CURSOR_SECRET (min 16 chars) used to generate opaque pagination cursors."
  default     = ""
}

variable "database_ssl" {
  type        = bool
  description = "Whether to set DATABASE_SSL=true."
  default     = true
}

variable "db_host" {
  type        = string
  description = "Optional non-secret DB host to use when DATABASE_URL secret does not include host."
  default     = ""
}

variable "db_port" {
  type        = number
  description = "Optional non-secret DB port to use when DATABASE_URL secret does not include port."
  default     = 0
}

variable "db_name" {
  type        = string
  description = "Optional non-secret DB name to use when DATABASE_URL secret does not include dbname."
  default     = ""
}

variable "cognito_issuer" {
  type        = string
  description = "Cognito issuer URL (COGNITO_ISSUER)."
  default     = ""

  validation {
    condition     = var.create_cognito || length(var.cognito_issuer) > 0
    error_message = "When create_cognito=false, cognito_issuer must be set."
  }
}

variable "cognito_audience" {
  type        = string
  description = "Cognito audience/client ID (COGNITO_AUDIENCE)."
  default     = ""

  validation {
    condition     = var.create_cognito || length(var.cognito_audience) > 0
    error_message = "When create_cognito=false, cognito_audience must be set."
  }
}

variable "create_cognito" {
  type        = bool
  description = "Whether to provision a Cognito user pool + app client in this stack."
  default     = true
}

variable "cognito_user_pool_domain_prefix" {
  type        = string
  description = "Optional Cognito hosted UI domain prefix. If empty, no domain is created."
  default     = ""
}


variable "ingestion_api_base_url" {
  type        = string
  description = "Base URL for ingestion API (token proxy)."
  default     = "https://gdjhoo5vn0.execute-api.us-east-2.amazonaws.com"
}

variable "privacy_min_group_threshold" {
  type        = number
  description = "Minimum group threshold for privacy suppression."
  default     = 5
}

variable "agent_releases_manifest_url" {
  type        = string
  description = "Absolute URL to the agent releases manifest JSON (AGENT_RELEASES_MANIFEST_URL). Leave empty to disable agent download endpoints."
  default     = ""
}

variable "agent_download_base_url" {
  type        = string
  description = "Optional base URL for resolving relative agent download URLs or S3 keys in the manifest (AGENT_DOWNLOAD_BASE_URL)."
  default     = ""
}

variable "agent_releases_cache_ttl_ms" {
  type        = number
  description = "Optional cache TTL (ms) for the agent releases manifest fetch (AGENT_RELEASES_CACHE_TTL_MS)."
  default     = 60000
}
