variable "aws_region" {
  description = "AWS region for all resources"
  type        = string
  default     = "us-east-2"
}

variable "aws_account_id" {
  description = "AWS account ID"
  type        = string
  default     = "851307004142"
}

variable "aws_profile" {
  description = "AWS CLI profile to use for Terraform AWS provider"
  type        = string
  default     = ""
}

variable "aws_assume_role_arn" {
  description = "Optional role ARN to assume for all AWS operations (helps when your default credentials are in a different account)."
  type        = string
  default     = ""
}

variable "project_name" {
  description = "Logical name for this project"
  type        = string
  default     = "scalepad-agent-api"
}

variable "environment" {
  description = "Deployment environment (e.g. dev, staging, prod)"
  type        = string
  default     = "dev"
}

variable "github_owner" {
  description = "GitHub organization/user that owns this repository (for CI OIDC trust)"
  type        = string
  default     = "Caspira"
}

variable "github_repo" {
  description = "GitHub repository name (without owner) for CI OIDC trust"
  type        = string
  default     = "scalepad-agent-services"
}

variable "github_oidc_subjects" {
  description = "List of GitHub OIDC `sub` claim patterns allowed to assume the CI role (e.g. `repo:OWNER/REPO:*` or `repo:OWNER/REPO:ref:refs/heads/main`). If empty, defaults to a single entry derived from github_owner/github_repo."
  type        = list(string)
  default     = []
}

# Cognito / API Gateway JWT authorizer (enrollment tokens routes).
#
# The stateless agent API module uses an HTTP API JWT authorizer when both
# issuer + audience are set. Leave empty to deploy the routes unauthenticated.
variable "enrollment_tokens_jwt_issuer" {
  description = "JWT issuer for enrollment token management endpoints (e.g. Cognito user pool issuer URL)"
  type        = string
  default     = ""
}

variable "enrollment_tokens_jwt_audience" {
  description = "JWT audience for enrollment token management endpoints (typically a Cognito app client id)"
  type        = string
  default     = ""
}

# Convenience aliases (if you prefer Cognito-centric variable names).
# These are not used directly by modules unless the enrollment_tokens_* vars are unset.
variable "cognito_issuer" {
  description = "Cognito issuer URL (alias for enrollment_tokens_jwt_issuer)"
  type        = string
  default     = ""
}

variable "cognito_audience" {
  description = "Cognito audience (alias for enrollment_tokens_jwt_audience)"
  type        = string
  default     = ""
}

variable "cognito_app_client_id" {
  description = "Cognito app client id (alias for enrollment_tokens_jwt_audience)"
  type        = string
  default     = ""
}

variable "cognito_user_pool_id" {
  description = "Cognito user pool id (currently unused by this Terraform; included for completeness)"
  type        = string
  default     = ""
}
