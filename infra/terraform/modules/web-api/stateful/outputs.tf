output "certificate_arn" {
  value       = local.certificate_arn_effective
  description = "ACM certificate ARN used for the HTTPS listener (created or provided)."
}

output "certificate_validation_dns_records" {
  value = try(
    [
      for dvo in aws_acm_certificate.api[0].domain_validation_options : {
        name  = dvo.resource_record_name
        type  = dvo.resource_record_type
        value = dvo.resource_record_value
      }
    ],
    [],
  )
  description = "DNS records required to validate the ACM certificate (if created)."
}

output "cognito_user_pool_id" {
  value       = try(aws_cognito_user_pool.webapp[0].id, null)
  description = "Cognito user pool ID (when create_cognito=true)."
}

output "cognito_app_client_id" {
  value       = try(aws_cognito_user_pool_client.webapp[0].id, null)
  description = "Cognito app client ID (when create_cognito=true)."
}

output "cognito_issuer" {
  value       = local.cognito_issuer_effective
  description = "Issuer URL used by the API for JWT verification."
}

output "cognito_audience" {
  value       = local.cognito_audience_effective
  description = "Audience/client ID used by the API for JWT verification."
}

