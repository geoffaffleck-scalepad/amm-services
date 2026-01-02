locals {
  cognito_enabled = var.create_cognito
}

resource "aws_cognito_user_pool" "webapp" {
  count = local.cognito_enabled ? 1 : 0
  name  = "${local.app_name}-user-pool"

  auto_verified_attributes = ["email"]

  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 7
  }
}

resource "aws_cognito_user_group" "platform_admin" {
  count        = local.cognito_enabled ? 1 : 0
  name         = "platform_admin"
  user_pool_id = aws_cognito_user_pool.webapp[0].id
  precedence   = 1
}

resource "aws_cognito_user_group" "partner_admin" {
  count        = local.cognito_enabled ? 1 : 0
  name         = "partner_admin"
  user_pool_id = aws_cognito_user_pool.webapp[0].id
  precedence   = 2
}

resource "aws_cognito_user_group" "partner_editor" {
  count        = local.cognito_enabled ? 1 : 0
  name         = "partner_editor"
  user_pool_id = aws_cognito_user_pool.webapp[0].id
  precedence   = 3
}

resource "aws_cognito_user_group" "partner_viewer" {
  count        = local.cognito_enabled ? 1 : 0
  name         = "partner_viewer"
  user_pool_id = aws_cognito_user_pool.webapp[0].id
  precedence   = 4
}

resource "aws_cognito_user_pool_client" "webapp" {
  count        = local.cognito_enabled ? 1 : 0
  name         = "${local.app_name}-app-client"
  user_pool_id = aws_cognito_user_pool.webapp[0].id

  generate_secret = false

  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_USER_PASSWORD_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]

  prevent_user_existence_errors = "ENABLED"
}

resource "aws_cognito_user_pool_domain" "webapp" {
  count        = local.cognito_enabled && length(var.cognito_user_pool_domain_prefix) > 0 ? 1 : 0
  domain       = var.cognito_user_pool_domain_prefix
  user_pool_id = aws_cognito_user_pool.webapp[0].id
}

locals {
  cognito_issuer_effective   = local.cognito_enabled ? "https://cognito-idp.${var.aws_region}.amazonaws.com/${aws_cognito_user_pool.webapp[0].id}" : var.cognito_issuer
  cognito_audience_effective = local.cognito_enabled ? aws_cognito_user_pool_client.webapp[0].id : var.cognito_audience
}
