# HTTP API (NFR1.2, NFR1.12, NFR1.13, NFR3.2, NFR8.6): JWT authorizer on every route except
# GET /api/health, explicit default route throttling of 5 rps with bursts of 10, JSON access
# log with only requestId, routeKey, status and responseLatency, kept 14 days.
locals {
  # U1 (walking skeleton): 9 routes.
  u1_api_routes = {
    "GET /api/health"                     = false
    "GET /api/me"                         = true
    "GET /api/goals/active"               = true
    "POST /api/goals"                     = true
    "GET /api/sessions/active"            = true
    "POST /api/sessions"                  = true
    "PATCH /api/sessions/{id}"            = true
    "POST /api/sessions/{id}/close"       = true
    "GET /api/sessions/last-closing-note" = true
  }

  # U2 (metas completas, infrastructure-specification.md): 13 routes, all behind the authorizer.
  u2_api_routes = {
    "PATCH /api/goals/{goalId}"                           = true
    "POST /api/goals/{goalId}/milestones"                 = true
    "PATCH /api/goals/{goalId}/milestones/{milestoneId}"  = true
    "DELETE /api/goals/{goalId}/milestones/{milestoneId}" = true
    "POST /api/goals/{goalId}/sources"                    = true
    "DELETE /api/goals/{goalId}/sources/{sourceId}"       = true
    "POST /api/goals/{goalId}/finish"                     = true
    "POST /api/goals/{goalId}/activate"                   = true
    "GET /api/goals"                                      = true
    "GET /api/waitlist"                                   = true
    "POST /api/waitlist"                                  = true
    "DELETE /api/waitlist/{interestId}"                   = true
    "POST /api/waitlist/{interestId}/activate"            = true
  }

  # U4 (avance, infrastructure-specification.md): 3 routes behind the authorizer. The discard route
  # of U3 was never declared here (the U3 tests called the function directly), so "Descartar
  # sesión" would have answered 404 in production; U4 adds it with its own two.
  u4_api_routes = {
    "GET /api/progress"               = true
    "GET /api/goals/{goalId}"         = true
    "POST /api/sessions/{id}/discard" = true
  }

  # 25 routes. tests/app.tftest.hcl checks them against api/src/http/routes.json, the route table
  # exported from the function's router (scripts/export-routes.mjs).
  api_routes = merge(local.u1_api_routes, local.u2_api_routes, local.u4_api_routes)
}

resource "aws_apigatewayv2_api" "http" {
  name          = "mlc-api"
  protocol_type = "HTTP"
}

resource "aws_apigatewayv2_authorizer" "jwt" {
  api_id           = aws_apigatewayv2_api.http.id
  name             = "mlc-cognito-jwt"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]

  jwt_configuration {
    issuer   = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.main.id}"
    audience = [aws_cognito_user_pool_client.web.id]
  }
}

resource "aws_apigatewayv2_integration" "lambda" {
  api_id                 = aws_apigatewayv2_api.http.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_alias.live.invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = 7000
}

resource "aws_apigatewayv2_route" "routes" {
  for_each = local.api_routes

  api_id             = aws_apigatewayv2_api.http.id
  route_key          = each.key
  target             = "integrations/${aws_apigatewayv2_integration.lambda.id}"
  authorization_type = each.value ? "JWT" : "NONE"
  authorizer_id      = each.value ? aws_apigatewayv2_authorizer.jwt.id : null
}

resource "aws_cloudwatch_log_group" "api_access" {
  name              = "/aws/apigateway/mlc-api"
  retention_in_days = 14
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.http.id
  name        = "$default"
  auto_deploy = true

  # Explicit: the AWS default limit is far higher (NFR3.2, cost cap). Applies to each route.
  default_route_settings {
    throttling_rate_limit  = 5
    throttling_burst_limit = 10
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_access.arn
    format = jsonencode({
      requestId       = "$context.requestId"
      routeKey        = "$context.routeKey"
      status          = "$context.status"
      responseLatency = "$context.responseLatency"
    })
  }
}
