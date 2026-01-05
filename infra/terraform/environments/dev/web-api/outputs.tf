output "ecs_cluster_name" {
  value = module.stateless.ecs_cluster_name
}

output "ecs_service_name" {
  value = module.stateless.ecs_service_name
}

output "alb_dns_name" {
  value       = module.stateless.alb_dns_name
  description = "Only set when this module created the ALB."
}

output "github_actions_role_arn" {
  value       = module.stateless.github_actions_role_arn
  description = "Set this value as the GitHub secret AWS_OIDC_ROLE_ARN (preferred) or AWS_ROLE_TO_ASSUME."
}

output "certificate_arn" {
  value       = module.stateful.certificate_arn
  description = "ACM certificate ARN used for the HTTPS listener (created or provided)."
}

output "certificate_validation_dns_records" {
  value       = module.stateful.certificate_validation_dns_records
  description = "DNS records required to validate the ACM certificate (if created)."
}

output "cognito_user_pool_id" {
  value       = module.stateful.cognito_user_pool_id
  description = "Cognito user pool ID (when create_cognito=true)."
}

output "cognito_app_client_id" {
  value       = module.stateful.cognito_app_client_id
  description = "Cognito app client ID (when create_cognito=true)."
}

output "cognito_issuer" {
  value       = module.stateful.cognito_issuer
  description = "Issuer URL used by the API for JWT verification."
}

output "cognito_audience" {
  value       = module.stateful.cognito_audience
  description = "Audience/client ID used by the API for JWT verification."
}
