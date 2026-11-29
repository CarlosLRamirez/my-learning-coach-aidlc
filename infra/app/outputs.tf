# Outputs read by the pipeline (deploy.yml) to upload the app and to write /config.json.
output "site_url" {
  value = "https://${local.use_custom_domain ? local.fqdn : aws_cloudfront_distribution.web.domain_name}"
}

output "distribution_id" {
  value = aws_cloudfront_distribution.web.id
}

output "web_bucket" {
  value = aws_s3_bucket.web.bucket
}

output "function_name" {
  value = aws_lambda_function.api.function_name
}

output "function_alias" {
  value = aws_lambda_alias.live.name
}

output "api_id" {
  value = aws_apigatewayv2_api.http.id
}

output "table_name" {
  value = aws_dynamodb_table.data.name
}

output "region" {
  value = var.region
}

# Public identifiers of the user pool (not secrets): they go to /config.json.
output "user_pool_id" {
  value = aws_cognito_user_pool.main.id
}

output "user_pool_client_id" {
  value = aws_cognito_user_pool_client.web.id
}
