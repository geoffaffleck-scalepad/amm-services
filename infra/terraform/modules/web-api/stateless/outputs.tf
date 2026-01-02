output "ecs_cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "ecs_service_name" {
  value = aws_ecs_service.api.name
}

output "alb_dns_name" {
  value       = try(aws_lb.this[0].dns_name, null)
  description = "Only set when this module created the ALB."
}

output "github_actions_role_arn" {
  value       = aws_iam_role.github_actions_deploy.arn
  description = "Set this value as the GitHub secret AWS_ROLE_TO_ASSUME."
}

