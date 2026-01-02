variable "aws_region" {
  type        = string
  description = "AWS region for the Terraform backend resources."
  default     = "us-east-2"
}

variable "aws_account_id" {
  type        = string
  description = "AWS account ID Terraform must run against (guardrail)."
  default     = "851307004142"
}

variable "aws_profile" {
  type        = string
  description = "Optional AWS CLI profile to use (SSO/local dev)."
  default     = ""
}

variable "bucket_name" {
  type        = string
  description = "Globally-unique S3 bucket name for Terraform state."
  default     = "scalepad-agent-services-tfstate-851307004142-us-east-2"
}

variable "lock_table_name" {
  type        = string
  description = "DynamoDB table name for Terraform state locks."
  default     = "scalepad-agent-services-tf-locks"
}

