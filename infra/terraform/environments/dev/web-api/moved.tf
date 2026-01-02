###############################
# State Moves (Root → Modules)
###############################
#
# This environment root used to define resources directly in this directory.
# It now composes two modules:
# - module.stateful  (ACM + Cognito)
# - module.stateless (ECS/ALB/IAM)
#
# These `moved` blocks let Terraform adopt existing resources by moving state
# addresses, avoiding destroy/recreate during the first apply after refactors.

# --- Stateless (ECS/ALB/IAM runtime) ---
moved {
  from = aws_cloudwatch_log_group.api
  to   = module.stateless.aws_cloudwatch_log_group.api
}

moved {
  from = aws_ecs_cluster.this
  to   = module.stateless.aws_ecs_cluster.this
}

moved {
  from = aws_iam_role.task_execution
  to   = module.stateless.aws_iam_role.task_execution
}

moved {
  from = aws_iam_role_policy_attachment.task_execution_ecs
  to   = module.stateless.aws_iam_role_policy_attachment.task_execution_ecs
}

moved {
  from = aws_iam_role_policy.task_execution_secrets
  to   = module.stateless.aws_iam_role_policy.task_execution_secrets
}

moved {
  from = aws_iam_role.task
  to   = module.stateless.aws_iam_role.task
}

moved {
  from = aws_security_group.alb
  to   = module.stateless.aws_security_group.alb
}

moved {
  from = aws_security_group.service
  to   = module.stateless.aws_security_group.service
}

moved {
  from = aws_lb.this
  to   = module.stateless.aws_lb.this
}

moved {
  from = aws_lb_listener.https
  to   = module.stateless.aws_lb_listener.https
}

moved {
  from = aws_lb_listener.http
  to   = module.stateless.aws_lb_listener.http
}

moved {
  from = aws_lb_target_group.api
  to   = module.stateless.aws_lb_target_group.api
}

moved {
  from = aws_lb_listener_rule.api
  to   = module.stateless.aws_lb_listener_rule.api
}

moved {
  from = aws_ecs_task_definition.api
  to   = module.stateless.aws_ecs_task_definition.api
}

moved {
  from = aws_ecs_service.api
  to   = module.stateless.aws_ecs_service.api
}

moved {
  from = aws_iam_role.github_actions_deploy
  to   = module.stateless.aws_iam_role.github_actions_deploy
}

moved {
  from = aws_iam_policy.github_actions_deploy
  to   = module.stateless.aws_iam_policy.github_actions_deploy
}

moved {
  from = aws_iam_role_policy_attachment.github_actions_deploy
  to   = module.stateless.aws_iam_role_policy_attachment.github_actions_deploy
}

# --- Stateful (ACM + Cognito) ---
moved {
  from = aws_acm_certificate.api
  to   = module.stateful.aws_acm_certificate.api
}

moved {
  from = aws_route53_record.api_cert_validation
  to   = module.stateful.aws_route53_record.api_cert_validation
}

moved {
  from = aws_acm_certificate_validation.api
  to   = module.stateful.aws_acm_certificate_validation.api
}

moved {
  from = tls_private_key.api
  to   = module.stateful.tls_private_key.api
}

moved {
  from = tls_self_signed_cert.api
  to   = module.stateful.tls_self_signed_cert.api
}

moved {
  from = aws_acm_certificate.api_self_signed
  to   = module.stateful.aws_acm_certificate.api_self_signed
}

moved {
  from = aws_cognito_user_pool.webapp
  to   = module.stateful.aws_cognito_user_pool.webapp
}

moved {
  from = aws_cognito_user_group.platform_admin
  to   = module.stateful.aws_cognito_user_group.platform_admin
}

moved {
  from = aws_cognito_user_group.partner_admin
  to   = module.stateful.aws_cognito_user_group.partner_admin
}

moved {
  from = aws_cognito_user_group.partner_editor
  to   = module.stateful.aws_cognito_user_group.partner_editor
}

moved {
  from = aws_cognito_user_group.partner_viewer
  to   = module.stateful.aws_cognito_user_group.partner_viewer
}

moved {
  from = aws_cognito_user_pool_client.webapp
  to   = module.stateful.aws_cognito_user_pool_client.webapp
}

moved {
  from = aws_cognito_user_pool_domain.webapp
  to   = module.stateful.aws_cognito_user_pool_domain.webapp
}

