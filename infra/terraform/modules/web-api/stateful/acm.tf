locals {
  certificate_dns_enabled         = var.create_certificate && var.enable_https_listener && var.existing_alb_listener_arn == ""
  certificate_self_signed_enabled = var.create_self_signed_certificate && var.existing_alb_listener_arn == ""
}

resource "aws_acm_certificate" "api" {
  count                     = local.certificate_dns_enabled ? 1 : 0
  domain_name               = var.certificate_domain_name
  subject_alternative_names = var.certificate_subject_alternative_names
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "api_cert_validation" {
  count = local.certificate_dns_enabled && length(var.route53_zone_id) > 0 ? length(aws_acm_certificate.api[0].domain_validation_options) : 0

  zone_id = var.route53_zone_id
  name    = aws_acm_certificate.api[0].domain_validation_options[count.index].resource_record_name
  type    = aws_acm_certificate.api[0].domain_validation_options[count.index].resource_record_type
  records = [aws_acm_certificate.api[0].domain_validation_options[count.index].resource_record_value]
  ttl     = 60
}

resource "aws_acm_certificate_validation" "api" {
  count = local.certificate_dns_enabled && length(var.route53_zone_id) > 0 && var.certificate_wait_for_validation ? 1 : 0

  certificate_arn         = aws_acm_certificate.api[0].arn
  validation_record_fqdns = aws_route53_record.api_cert_validation[*].fqdn
}

resource "tls_private_key" "api" {
  count     = local.certificate_self_signed_enabled ? 1 : 0
  algorithm = "RSA"
  rsa_bits  = 2048
}

resource "tls_self_signed_cert" "api" {
  count           = local.certificate_self_signed_enabled ? 1 : 0
  private_key_pem = tls_private_key.api[0].private_key_pem

  subject {
    common_name = var.self_signed_certificate_common_name
  }

  validity_period_hours = var.self_signed_certificate_validity_hours
  allowed_uses          = ["digital_signature", "key_encipherment", "server_auth"]

  dns_names = distinct(
    concat([var.self_signed_certificate_common_name], var.self_signed_certificate_subject_alternative_names),
  )
}

resource "aws_acm_certificate" "api_self_signed" {
  count            = local.certificate_self_signed_enabled ? 1 : 0
  private_key      = tls_private_key.api[0].private_key_pem
  certificate_body = tls_self_signed_cert.api[0].cert_pem

  lifecycle {
    create_before_destroy = true
  }
}

locals {
  certificate_arn_effective = local.certificate_dns_enabled ? (
    var.certificate_wait_for_validation && length(var.route53_zone_id) > 0
    ? try(aws_acm_certificate_validation.api[0].certificate_arn, aws_acm_certificate.api[0].arn)
    : aws_acm_certificate.api[0].arn
  ) : local.certificate_self_signed_enabled ? aws_acm_certificate.api_self_signed[0].arn : var.certificate_arn
}
