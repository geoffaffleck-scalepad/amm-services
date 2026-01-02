variable "aws_region" {
  type        = string
  description = "AWS region to deploy into."
}

variable "name_prefix" {
  type        = string
  description = "Prefix for created AWS resources."
}

# TLS/ACM
variable "enable_https_listener" {
  type        = bool
  description = "Whether HTTPS listener is enabled (used to decide whether to create/require a certificate)."
}

variable "existing_alb_listener_arn" {
  type        = string
  description = "If set, this stack does not create ALB listeners (used to decide whether to create/require a certificate)."
}

variable "create_certificate" {
  type        = bool
  description = "Whether to create an ACM certificate for the HTTPS listener (DNS validation)."
}

variable "certificate_domain_name" {
  type        = string
  description = "Primary domain name for the ACM certificate (e.g., api.example.com). Required when create_certificate=true."
  default     = ""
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
}

variable "create_self_signed_certificate" {
  type        = bool
  description = "Whether to generate a self-signed certificate (via TLS provider) and import it into ACM."
}

variable "self_signed_certificate_common_name" {
  type        = string
  description = "Common Name (CN) for the generated self-signed certificate. Use 'localhost' for dev."
}

variable "self_signed_certificate_subject_alternative_names" {
  type        = list(string)
  description = "Optional SANs for the self-signed certificate."
}

variable "self_signed_certificate_validity_hours" {
  type        = number
  description = "Validity period (hours) for the self-signed certificate."
}

variable "certificate_arn" {
  type        = string
  description = "Existing ACM certificate ARN for HTTPS listener when not creating one."
  default     = ""
}

# Cognito
variable "create_cognito" {
  type        = bool
  description = "Whether to create a Cognito user pool + app client for the web API."
}

variable "cognito_user_pool_domain_prefix" {
  type        = string
  description = "Optional Cognito hosted domain prefix."
  default     = ""
}

variable "cognito_issuer" {
  type        = string
  description = "Issuer URL used by the API for JWT verification when create_cognito=false."
  default     = ""
}

variable "cognito_audience" {
  type        = string
  description = "Audience/client ID used by the API for JWT verification when create_cognito=false."
  default     = ""
}

