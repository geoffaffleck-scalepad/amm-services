variable "project_name" {
  type = string
}

variable "environment" {
  type = string
}

variable "uploads_bucket_name" {
  type = string
}

variable "uploads_queue_url" {
  type = string
}

variable "uploads_queue_arn" {
  type = string
}

variable "db_endpoint" {
  type = string
}

variable "db_name" {
  type = string
}

variable "db_user" {
  type = string
}

variable "db_master_secret_arn" {
  type = string
}

# Lambda code package location (S3-based deployments).
variable "lambda_artifacts_bucket_name" {
  type = string
}

variable "lambda_artifacts_key" {
  type = string
}

# Optional JWT authorizer configuration for enrollment token management endpoints.
# If issuer/audience are unset, routes will be deployed without an authorizer.
variable "enrollment_tokens_jwt_issuer" {
  type    = string
  default = ""
}

variable "enrollment_tokens_jwt_audience" {
  type    = string
  default = ""
}

# Heartbeat queue configuration
variable "heartbeats_queue_url" {
  type        = string
  description = "URL of the SQS queue for heartbeat messages"
}

variable "heartbeats_queue_arn" {
  type        = string
  description = "ARN of the SQS queue for heartbeat messages"
}
