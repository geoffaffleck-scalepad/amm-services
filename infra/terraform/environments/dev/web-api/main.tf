module "stateful" {
  source = "../../../modules/web-api/stateful"

  aws_region  = var.aws_region
  name_prefix = var.name_prefix

  # TLS/ACM (optional)
  enable_https_listener                             = var.enable_https_listener
  existing_alb_listener_arn                         = var.existing_alb_listener_arn
  create_certificate                                = var.create_certificate
  certificate_domain_name                           = var.certificate_domain_name
  certificate_subject_alternative_names             = var.certificate_subject_alternative_names
  route53_zone_id                                   = var.route53_zone_id
  certificate_wait_for_validation                   = var.certificate_wait_for_validation
  create_self_signed_certificate                    = var.create_self_signed_certificate
  self_signed_certificate_common_name               = var.self_signed_certificate_common_name
  self_signed_certificate_subject_alternative_names = var.self_signed_certificate_subject_alternative_names
  self_signed_certificate_validity_hours            = var.self_signed_certificate_validity_hours
  certificate_arn                                   = var.certificate_arn

  # Cognito (optional)
  create_cognito                  = var.create_cognito
  cognito_user_pool_domain_prefix = var.cognito_user_pool_domain_prefix
  cognito_issuer                  = var.cognito_issuer
  cognito_audience                = var.cognito_audience
}

module "stateless" {
  source = "../../../modules/web-api/stateless"

  aws_region          = var.aws_region
  aws_account_id      = var.aws_account_id
  aws_assume_role_arn = var.aws_assume_role_arn

  github_owner                           = var.github_owner
  github_repo                            = var.github_repo
  github_repos                           = var.github_repos
  github_branch                          = var.github_branch
  github_branches                        = var.github_branches
  github_repo_branches                   = var.github_repo_branches
  github_oidc_provider_arn               = var.github_oidc_provider_arn
  create_github_oidc_provider            = var.create_github_oidc_provider
  github_actions_role_name               = var.github_actions_role_name
  ecr_repository_name                    = var.ecr_repository_name
  deploy_web_s3_bucket_names             = var.deploy_web_s3_bucket_names
  deploy_web_cloudfront_distribution_ids = var.deploy_web_cloudfront_distribution_ids
  agent_downloads_s3_bucket_names        = var.agent_downloads_s3_bucket_names

  name_prefix           = var.name_prefix
  vpc_id                = var.vpc_id
  public_subnet_ids     = var.public_subnet_ids
  private_subnet_ids    = var.private_subnet_ids
  allowed_ingress_cidrs = var.allowed_ingress_cidrs

  enable_http_listener  = var.enable_http_listener
  enable_https_listener = var.enable_https_listener

  existing_alb_listener_arn      = var.existing_alb_listener_arn
  existing_alb_security_group_id = var.existing_alb_security_group_id
  hostnames                      = var.hostnames

  # Resolved/canonical cert + cognito values come from the stateful module.
  certificate_arn  = module.stateful.certificate_arn
  cognito_issuer   = module.stateful.cognito_issuer
  cognito_audience = module.stateful.cognito_audience

  container_image      = var.container_image
  container_image_tag  = var.container_image_tag
  desired_count        = var.desired_count
  container_port       = var.container_port
  ecs_assign_public_ip = var.ecs_assign_public_ip
  cpu                  = var.cpu
  memory               = var.memory
  log_retention_days   = var.log_retention_days

  database_url_secret_arn      = var.database_url_secret_arn
  pagination_cursor_secret_arn = var.pagination_cursor_secret_arn
  database_ssl                 = var.database_ssl
  db_host                      = var.db_host
  db_name                      = var.db_name
  db_port                      = var.db_port

  privacy_min_group_threshold = var.privacy_min_group_threshold
  ingestion_api_base_url      = var.ingestion_api_base_url

  agent_releases_manifest_url = var.agent_releases_manifest_url
  agent_releases_cache_ttl_ms = var.agent_releases_cache_ttl_ms
  agent_download_base_url     = var.agent_download_base_url
}
