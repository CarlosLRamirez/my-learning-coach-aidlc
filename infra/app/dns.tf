# Custom domain, only when domain_name is set. The hosted zone already exists in this account (Q3):
# read, never created. Terraform adds the DNS validation record of the certificate and the A/AAAA
# aliases to the distribution. Without a domain none of this exists.
data "aws_route53_zone" "app" {
  count = local.use_custom_domain ? 1 : 0

  name         = var.domain_name
  private_zone = false
}

resource "aws_acm_certificate" "app" {
  count = local.use_custom_domain ? 1 : 0

  domain_name       = local.fqdn
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true

    precondition {
      condition     = var.app_subdomain != ""
      error_message = "app_subdomain is required when domain_name is set."
    }
  }
}

# One domain, one validation record.
resource "aws_route53_record" "certificate_validation" {
  count = local.use_custom_domain ? 1 : 0

  zone_id         = data.aws_route53_zone.app[0].zone_id
  name            = tolist(aws_acm_certificate.app[0].domain_validation_options)[0].resource_record_name
  type            = tolist(aws_acm_certificate.app[0].domain_validation_options)[0].resource_record_type
  records         = [tolist(aws_acm_certificate.app[0].domain_validation_options)[0].resource_record_value]
  ttl             = 300
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "app" {
  count = local.use_custom_domain ? 1 : 0

  certificate_arn         = aws_acm_certificate.app[0].arn
  validation_record_fqdns = [aws_route53_record.certificate_validation[0].fqdn]
}

resource "aws_route53_record" "app_ipv4" {
  count = local.use_custom_domain ? 1 : 0

  zone_id = data.aws_route53_zone.app[0].zone_id
  name    = local.fqdn
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.web.domain_name
    zone_id                = aws_cloudfront_distribution.web.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "app_ipv6" {
  count = local.use_custom_domain ? 1 : 0

  zone_id = data.aws_route53_zone.app[0].zone_id
  name    = local.fqdn
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.web.domain_name
    zone_id                = aws_cloudfront_distribution.web.hosted_zone_id
    evaluate_target_health = false
  }
}
