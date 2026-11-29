# API function (NFR2.1, NFR5.2, NFR5.3): Node.js 22 on arm64, 512 MB, 6 s.
# Terraform creates it with the package of the same commit, publishes version 1 and points the
# `live` alias at it. From then on only the pipeline changes the code and moves the alias, so
# Terraform ignores those attributes (cicd-pipeline.md, first deploy).
resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/mlc-api"
  retention_in_days = 14
}

resource "aws_iam_role" "lambda" {
  name                 = "mlc-api-function"
  path                 = "/mlc/"
  permissions_boundary = local.boundary_arn
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

# Least privilege: only its table (and future indexes) and its own log group.
resource "aws_iam_role_policy" "lambda" {
  name = "mlc-api-function-access"
  role = aws_iam_role.lambda.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "OwnTable"
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query", "dynamodb:TransactWriteItems", "dynamodb:ConditionCheckItem"]
        Resource = [aws_dynamodb_table.data.arn, "${aws_dynamodb_table.data.arn}/index/*"]
      },
      {
        Sid      = "OwnLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["${aws_cloudwatch_log_group.lambda.arn}:*"]
      },
    ]
  })
}

resource "aws_lambda_function" "api" {
  function_name = "mlc-api"
  role          = aws_iam_role.lambda.arn
  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handler"
  memory_size   = 512
  timeout       = 6
  filename      = var.lambda_package_path
  publish       = true

  environment {
    variables = {
      TABLE_NAME = aws_dynamodb_table.data.name
      LOG_LEVEL  = "info"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.lambda.name
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash, publish]
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy.lambda]
}

resource "aws_lambda_alias" "live" {
  name             = "live"
  function_name    = aws_lambda_function.api.function_name
  function_version = aws_lambda_function.api.version

  lifecycle {
    ignore_changes = [function_version]
  }
}

resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "AllowHttpApiInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  qualifier     = aws_lambda_alias.live.name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}
