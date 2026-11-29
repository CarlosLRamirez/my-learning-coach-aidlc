# Application infrastructure checks with a mocked AWS provider: no credentials are used and
# nothing is created. Each run plans and "applies" against the mock, then asserts on the result.
mock_provider "aws" {
  # The provider still validates ARNs, so mocked identifiers must look real.
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }

  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mlc/mlc-api-function" }
  }

  mock_data "aws_route53_zone" {
    defaults = { zone_id = "Z0123456789EXAMPLE" }
  }

  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:us-east-1:123456789012:log-group:/aws/mlc" }
  }

  mock_resource "aws_dynamodb_table" {
    defaults = { arn = "arn:aws:dynamodb:us-east-1:123456789012:table/mlc-data" }
  }

  mock_resource "aws_lambda_alias" {
    defaults = {
      arn        = "arn:aws:lambda:us-east-1:123456789012:function:mlc-api:live"
      invoke_arn = "arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:123456789012:function:mlc-api:live/invocations"
    }
  }

  mock_resource "aws_cloudfront_function" {
    defaults = { arn = "arn:aws:cloudfront::123456789012:function/mlc-spa-rewrite" }
  }

  mock_resource "aws_cloudfront_distribution" {
    defaults = {
      arn            = "arn:aws:cloudfront::123456789012:distribution/E123EXAMPLE"
      domain_name    = "d111111abcdef8.cloudfront.net"
      hosted_zone_id = "Z2FDTNDATAQYW2"
    }
  }

  mock_resource "aws_acm_certificate_validation" {
    defaults = { certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/11111111-2222-3333-4444-555555555555" }
  }

  mock_resource "aws_apigatewayv2_api" {
    defaults = {
      api_endpoint  = "https://abc123.execute-api.us-east-1.amazonaws.com"
      execution_arn = "arn:aws:execute-api:us-east-1:123456789012:abc123"
    }
  }

  mock_resource "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/11111111-2222-3333-4444-555555555555"
      domain_validation_options = [{
        domain_name           = "coach.example.com"
        resource_record_name  = "_abc.coach.example.com."
        resource_record_type  = "CNAME"
        resource_record_value = "_def.acm-validations.aws."
      }]
    }
  }
}

variables {
  domain_name         = "example.com"
  app_subdomain       = "coach"
  alert_email         = "alerts@example.com"
  lambda_package_path = "dist/api.zip"
}

run "web_bucket_blocks_public_access_and_is_read_only_through_oac" {
  command = apply

  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.web.block_public_acls,
      aws_s3_bucket_public_access_block.web.block_public_policy,
      aws_s3_bucket_public_access_block.web.ignore_public_acls,
      aws_s3_bucket_public_access_block.web.restrict_public_buckets,
    ])
    error_message = "The web bucket must block all public access."
  }

  assert {
    condition = (
      jsondecode(aws_s3_bucket_policy.web.policy).Statement[0].Principal.Service == "cloudfront.amazonaws.com" &&
      jsondecode(aws_s3_bucket_policy.web.policy).Statement[0].Action == "s3:GetObject" &&
      jsondecode(aws_s3_bucket_policy.web.policy).Statement[0].Condition.StringEquals["AWS:SourceArn"] == aws_cloudfront_distribution.web.arn
    )
    error_message = "Only this CloudFront distribution may read the bucket."
  }

  assert {
    condition = anytrue([
      for origin in aws_cloudfront_distribution.web.origin :
      origin.origin_access_control_id == aws_cloudfront_origin_access_control.web.id
    ])
    error_message = "The bucket origin must use the origin access control."
  }
}

run "cdn_has_no_custom_error_responses_and_rewrites_only_on_default_behavior" {
  command = apply

  assert {
    condition     = length(aws_cloudfront_distribution.web.custom_error_response) == 0
    error_message = "Custom error responses would turn API 403/404 into index.html."
  }

  assert {
    condition     = length(one(aws_cloudfront_distribution.web.default_cache_behavior).function_association) == 1
    error_message = "The SPA rewrite function must be on the default behavior (/*)."
  }

  assert {
    condition     = length(aws_cloudfront_distribution.web.ordered_cache_behavior) == 1
    error_message = "Exactly one ordered behavior (/api/*) is expected."
  }

  assert {
    condition = alltrue([
      for behavior in aws_cloudfront_distribution.web.ordered_cache_behavior :
      behavior.path_pattern == "/api/*" && length(behavior.function_association) == 0 &&
      behavior.cache_policy_id == data.aws_cloudfront_cache_policy.caching_disabled.id &&
      behavior.origin_request_policy_id == data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
    ])
    error_message = "/api/* must not be rewritten, must not be cached and must forward viewer headers."
  }
}

run "content_security_policy_allows_connect_to_self_and_cognito" {
  command = apply

  assert {
    condition = strcontains(
      one(one(aws_cloudfront_response_headers_policy.security.security_headers_config).content_security_policy).content_security_policy,
      "connect-src 'self' https://cognito-idp.us-east-1.amazonaws.com",
    )
    error_message = "The CSP must include connect-src 'self' plus the Cognito endpoint."
  }

  assert {
    condition = strcontains(
      one(one(aws_cloudfront_response_headers_policy.security.security_headers_config).content_security_policy).content_security_policy,
      "script-src 'self'",
    )
    error_message = "The CSP must only allow scripts from the same origin."
  }
}

run "api_default_route_throttling_is_5_rps_with_bursts_of_10" {
  command = apply

  assert {
    condition     = one(aws_apigatewayv2_stage.default.default_route_settings).throttling_rate_limit == 5
    error_message = "Default route rate limit must be 5 requests per second."
  }

  assert {
    condition     = one(aws_apigatewayv2_stage.default.default_route_settings).throttling_burst_limit == 10
    error_message = "Default route burst limit must be 10."
  }
}

run "jwt_authorizer_on_every_route_except_health" {
  command = apply

  # Since U4 the API has 25 routes (checked in u2_api_has_25_routes...); U1's 9 are all still there.
  assert {
    condition     = alltrue([for key in keys(local.u1_api_routes) : contains(keys(aws_apigatewayv2_route.routes), key)])
    error_message = "The 9 routes of U1 must still exist."
  }

  assert {
    condition = alltrue([
      for key, route in aws_apigatewayv2_route.routes :
      key == "GET /api/health" ? route.authorization_type == "NONE" : (route.authorization_type == "JWT" && route.authorizer_id == aws_apigatewayv2_authorizer.jwt.id)
    ])
    error_message = "Every route except GET /api/health must use the JWT authorizer."
  }
}

# U4: 22 became 25 (the 3 routes of u4_api_routes); the 13 of U2 are all still there.
run "u2_api_has_25_routes_including_the_13_of_u2" {
  command = apply

  assert {
    condition     = length(aws_apigatewayv2_route.routes) == 25
    error_message = "The API exposes exactly 25 routes: 9 of U1, 13 of U2 and 3 of U4."
  }

  assert {
    condition = alltrue([
      for key in [
        "PATCH /api/goals/{goalId}",
        "POST /api/goals/{goalId}/milestones",
        "PATCH /api/goals/{goalId}/milestones/{milestoneId}",
        "DELETE /api/goals/{goalId}/milestones/{milestoneId}",
        "POST /api/goals/{goalId}/sources",
        "DELETE /api/goals/{goalId}/sources/{sourceId}",
        "POST /api/goals/{goalId}/finish",
        "POST /api/goals/{goalId}/activate",
        "GET /api/goals",
        "GET /api/waitlist",
        "POST /api/waitlist",
        "DELETE /api/waitlist/{interestId}",
        "POST /api/waitlist/{interestId}/activate",
      ] : contains(keys(aws_apigatewayv2_route.routes), key)
    ])
    error_message = "Every U2 route of infrastructure-specification.md must exist."
  }
}

run "u2_routes_use_the_jwt_authorizer_and_the_live_alias" {
  command = apply

  assert {
    condition = alltrue([
      for key in keys(local.u2_api_routes) :
      aws_apigatewayv2_route.routes[key].authorization_type == "JWT" &&
      aws_apigatewayv2_route.routes[key].authorizer_id == aws_apigatewayv2_authorizer.jwt.id
    ])
    error_message = "No U2 route may be left without the JWT authorizer (NFR1.13)."
  }

  assert {
    condition = alltrue([
      for key in keys(local.u2_api_routes) :
      aws_apigatewayv2_route.routes[key].target == "integrations/${aws_apigatewayv2_integration.lambda.id}"
    ])
    error_message = "U2 routes must reach the function through the same integration (alias live)."
  }
}

# U4 (NFR1.22, cicd-pipeline.md): the routes declared here are exactly the routes of the function's
# router, as exported to api/src/http/routes.json, with the same authorization. A route missing on
# either side (like the U3 discard route was) fails this run.
run "u4_api_routes_match_the_router_routes_json" {
  command = apply

  assert {
    condition = (
      toset(keys(jsondecode(file("${path.module}/../../api/src/http/routes.json")).routes)) ==
      toset(keys(aws_apigatewayv2_route.routes))
    )
    error_message = "infra/app/api.tf and api/src/http/routes.json must declare the same routes."
  }

  assert {
    condition = alltrue([
      for key, needs_jwt in jsondecode(file("${path.module}/../../api/src/http/routes.json")).routes :
      lookup(local.api_routes, key, !needs_jwt) == needs_jwt
    ])
    error_message = "Every route must have the same authorization in api.tf and in the router."
  }
}

run "u4_routes_use_the_jwt_authorizer_and_the_live_alias" {
  command = apply

  assert {
    condition = alltrue([
      for key in ["GET /api/progress", "GET /api/goals/{goalId}", "POST /api/sessions/{id}/discard"] :
      aws_apigatewayv2_route.routes[key].authorization_type == "JWT" &&
      aws_apigatewayv2_route.routes[key].authorizer_id == aws_apigatewayv2_authorizer.jwt.id &&
      aws_apigatewayv2_route.routes[key].target == "integrations/${aws_apigatewayv2_integration.lambda.id}"
    ])
    error_message = "The 3 U4 routes (including the U3 discard route) need the JWT authorizer and the live alias."
  }
}

run "cognito_has_no_self_sign_up_and_the_designed_token_lifetimes" {
  command = apply

  assert {
    condition     = one(aws_cognito_user_pool.main.admin_create_user_config).allow_admin_create_user_only
    error_message = "Self sign-up must be disabled."
  }

  assert {
    condition     = one(aws_cognito_user_pool.main.password_policy).minimum_length >= 12
    error_message = "Passwords need at least 12 characters."
  }

  assert {
    condition = (
      aws_cognito_user_pool_client.web.access_token_validity == 15 &&
      aws_cognito_user_pool_client.web.id_token_validity == 15 &&
      aws_cognito_user_pool_client.web.refresh_token_validity == 30 &&
      one(aws_cognito_user_pool_client.web.token_validity_units).access_token == "minutes" &&
      one(aws_cognito_user_pool_client.web.token_validity_units).refresh_token == "days" &&
      aws_cognito_user_pool_client.web.enable_token_revocation &&
      !aws_cognito_user_pool_client.web.generate_secret
    )
    error_message = "Tokens must last 15 min (access, id) and 30 days (refresh), with revocation on."
  }

  assert {
    condition     = toset(aws_cognito_user_pool_client.web.explicit_auth_flows) == toset(["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"])
    error_message = "Only SRP and refresh-token flows are allowed."
  }
}

run "table_has_point_in_time_recovery_and_ttl" {
  command = apply

  assert {
    condition     = one(aws_dynamodb_table.data.point_in_time_recovery).enabled
    error_message = "Point-in-time recovery must be enabled."
  }

  assert {
    condition     = one(aws_dynamodb_table.data.point_in_time_recovery).recovery_period_in_days == 7
    error_message = "Point-in-time recovery must keep 7 days."
  }

  assert {
    condition     = one(aws_dynamodb_table.data.ttl).attribute_name == "expiresAt" && one(aws_dynamodb_table.data.ttl).enabled
    error_message = "TTL must be enabled on expiresAt."
  }

  assert {
    condition     = aws_dynamodb_table.data.billing_mode == "PAY_PER_REQUEST" && aws_dynamodb_table.data.deletion_protection_enabled
    error_message = "The table must be on demand and protected against deletion."
  }
}

run "function_role_only_reaches_its_own_table_and_logs" {
  command = apply

  assert {
    condition = alltrue(flatten([
      for statement in jsondecode(aws_iam_role_policy.lambda.policy).Statement : [
        for resource in statement.Resource :
        contains([
          aws_dynamodb_table.data.arn,
          "${aws_dynamodb_table.data.arn}/index/*",
          "${aws_cloudwatch_log_group.lambda.arn}:*",
        ], resource)
      ]
    ]))
    error_message = "The function role may only access its table and its log group."
  }

  assert {
    condition = alltrue([
      for statement in jsondecode(aws_iam_role_policy.lambda.policy).Statement :
      !contains(statement.Action, "dynamodb:Scan") && !contains(statement.Action, "dynamodb:*")
    ])
    error_message = "The function never scans the table nor gets wildcard DynamoDB actions."
  }

  assert {
    condition     = aws_iam_role.lambda.permissions_boundary == "arn:aws:iam::${data.aws_caller_identity.current.account_id}:policy/mlc/mlc-boundary"
    error_message = "The function role must carry the mlc-boundary permissions boundary."
  }
}

// NFR3.4: a removed resource cannot be referenced, so the source of the root is checked instead.
run "there_are_no_alarms_sns_resources_or_log_metric_filters" {
  command = plan

  assert {
    condition = length(fileset(path.module, "*.tf")) > 0 && alltrue([
      for name in fileset(path.module, "*.tf") :
      length(regexall("resource\\s+\"aws_(cloudwatch_metric_alarm|cloudwatch_composite_alarm|cloudwatch_log_metric_filter|sns_)", file("${path.module}/${name}"))) == 0
    ])
    error_message = "The Dev account has no CloudWatch alarms, SNS resources or log metric filters."
  }
}

run "budget_is_5_usd_with_forecast_and_actual_alerts" {
  command = apply

  assert {
    condition     = aws_budgets_budget.monthly.limit_amount == "5" && aws_budgets_budget.monthly.limit_unit == "USD" && aws_budgets_budget.monthly.time_unit == "MONTHLY"
    error_message = "The monthly budget must be 5 USD."
  }

  assert {
    condition = toset([
      for notification in aws_budgets_budget.monthly.notification :
      "${notification.notification_type}:${notification.threshold}"
    ]) == toset(["FORECASTED:60", "ACTUAL:100"])
    error_message = "Alerts at 60 % forecasted and 100 % actual."
  }
}

// FR2.2, NFR5.1: the file variables set domain_name = "example.com" and app_subdomain = "coach".
run "with_a_domain_there_is_a_certificate_and_its_validation_record" {
  command = apply

  assert {
    condition     = length(aws_acm_certificate.app) == 1 && aws_acm_certificate.app[0].domain_name == "coach.example.com" && aws_acm_certificate.app[0].validation_method == "DNS"
    error_message = "There must be one DNS-validated certificate for coach.example.com."
  }

  assert {
    condition = (
      length(aws_route53_record.certificate_validation) == 1 &&
      aws_route53_record.certificate_validation[0].zone_id == data.aws_route53_zone.app[0].zone_id &&
      aws_route53_record.certificate_validation[0].name == "_abc.coach.example.com." &&
      aws_route53_record.certificate_validation[0].type == "CNAME" &&
      aws_route53_record.certificate_validation[0].records == toset(["_def.acm-validations.aws."])
    )
    error_message = "The certificate needs its validation record in the app zone."
  }

  assert {
    condition = (
      aws_acm_certificate_validation.app[0].certificate_arn == aws_acm_certificate.app[0].arn &&
      aws_acm_certificate_validation.app[0].validation_record_fqdns == toset([aws_route53_record.certificate_validation[0].fqdn])
    )
    error_message = "The certificate validation must wait for the validation record."
  }
}

run "with_a_domain_the_distribution_uses_the_alias_certificate_and_tls_1_2" {
  command = apply

  assert {
    condition     = toset(aws_cloudfront_distribution.web.aliases) == toset(["coach.example.com"])
    error_message = "The distribution must have coach.example.com as its only alias."
  }

  assert {
    condition = (
      !coalesce(one(aws_cloudfront_distribution.web.viewer_certificate).cloudfront_default_certificate, false) &&
      one(aws_cloudfront_distribution.web.viewer_certificate).acm_certificate_arn == aws_acm_certificate_validation.app[0].certificate_arn &&
      one(aws_cloudfront_distribution.web.viewer_certificate).ssl_support_method == "sni-only"
    )
    error_message = "The distribution must use the validated ACM certificate with SNI."
  }

  assert {
    condition     = one(aws_cloudfront_distribution.web.viewer_certificate).minimum_protocol_version == "TLSv1.2_2021"
    error_message = "With a domain the minimum protocol must be TLSv1.2_2021."
  }
}

run "with_a_domain_there_are_a_and_aaaa_records_and_site_url_uses_it" {
  command = apply

  assert {
    condition     = aws_route53_record.app_ipv4[0].type == "A" && aws_route53_record.app_ipv6[0].type == "AAAA"
    error_message = "There must be one A and one AAAA record."
  }

  assert {
    condition = alltrue([
      for record in [aws_route53_record.app_ipv4[0], aws_route53_record.app_ipv6[0]] : (
        record.zone_id == data.aws_route53_zone.app[0].zone_id &&
        record.name == "coach.example.com" &&
        one(record.alias).name == aws_cloudfront_distribution.web.domain_name &&
        one(record.alias).zone_id == aws_cloudfront_distribution.web.hosted_zone_id
      )
    ])
    error_message = "A and AAAA must be aliases of coach.example.com to the distribution."
  }

  assert {
    condition     = output.site_url == "https://coach.example.com"
    error_message = "site_url must use the custom domain."
  }
}

run "without_a_domain_the_app_uses_the_cloudfront_address" {
  command = apply

  variables {
    domain_name   = ""
    app_subdomain = ""
  }

  assert {
    condition     = length(aws_acm_certificate.app) == 0 && length(aws_route53_record.app_ipv4) == 0 && length(aws_route53_record.app_ipv6) == 0
    error_message = "Without a domain there is no certificate nor DNS record."
  }

  assert {
    condition     = one(aws_cloudfront_distribution.web.viewer_certificate).cloudfront_default_certificate && length(coalesce(aws_cloudfront_distribution.web.aliases, [])) == 0
    error_message = "The distribution must use the default certificate and no aliases."
  }

  assert {
    condition     = output.site_url == "https://d111111abcdef8.cloudfront.net"
    error_message = "site_url must be the CloudFront address."
  }
}

run "a_domain_without_subdomain_is_rejected" {
  command = plan

  variables {
    app_subdomain = ""
  }

  expect_failures = [aws_acm_certificate.app]
}
