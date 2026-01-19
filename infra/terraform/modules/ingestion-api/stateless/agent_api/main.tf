data "aws_region" "current" {}

resource "aws_s3_bucket" "uploads" {
  bucket = var.uploads_bucket_name
}

resource "aws_iam_role" "lambda_role" {
  name = "${var.project_name}-agent-api-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "lambda_basic" {
  role       = aws_iam_role.lambda_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "lambda_extra" {
  name = "${var.project_name}-agent-api-extra-${var.environment}"
  role = aws_iam_role.lambda_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = [
          var.uploads_queue_arn,
          var.heartbeats_queue_arn
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "rds-db:connect"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue"
        ]
        Resource = var.db_master_secret_arn
      },
      {
        Effect = "Allow"
        Action = [
          "s3:PutObject"
        ]
        Resource = "arn:aws:s3:::${var.uploads_bucket_name}/*"
      }
    ]
  })
}

resource "aws_apigatewayv2_api" "http" {
  name          = "${var.project_name}-http-${var.environment}"
  protocol_type = "HTTP"
}

locals {
  enrollment_tokens_authorizer_enabled = var.enrollment_tokens_jwt_issuer != "" && var.enrollment_tokens_jwt_audience != ""
}

resource "aws_apigatewayv2_authorizer" "enrollment_tokens" {
  count            = local.enrollment_tokens_authorizer_enabled ? 1 : 0
  api_id           = aws_apigatewayv2_api.http.id
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  name             = "${var.project_name}-enrollment-tokens-auth-${var.environment}"

  jwt_configuration {
    issuer   = var.enrollment_tokens_jwt_issuer
    audience = [var.enrollment_tokens_jwt_audience]
  }
}

locals {
  enrollment_tokens_authorizer_id = local.enrollment_tokens_authorizer_enabled ? aws_apigatewayv2_authorizer.enrollment_tokens[0].id : null
  enrollment_tokens_auth_type     = local.enrollment_tokens_authorizer_enabled ? "JWT" : "NONE"
}

resource "aws_apigatewayv2_stage" "default" {
  api_id = aws_apigatewayv2_api.http.id
  name   = "$default"

  auto_deploy = true

  tags = {
    Name        = "${var.project_name}-http-${var.environment}-default-stage"
    Environment = var.environment
  }
}

resource "aws_lambda_function" "enrollment_tokens" {
  function_name = "${var.project_name}-enrollment-tokens-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.enrollment_tokens.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST         = var.db_endpoint
      DB_NAME         = var.db_name
      DB_USER         = var.db_user
      DB_SECRET_ARN   = var.db_master_secret_arn
      USAGE_BUCKET    = var.uploads_bucket_name
      USAGE_QUEUE_URL = var.uploads_queue_url
    }
  }
}

resource "aws_lambda_function" "devices_register" {
  function_name = "${var.project_name}-devices-register-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.devices_register.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST         = var.db_endpoint
      DB_NAME         = var.db_name
      DB_USER         = var.db_user
      DB_SECRET_ARN   = var.db_master_secret_arn
      USAGE_BUCKET    = var.uploads_bucket_name
      USAGE_QUEUE_URL = var.uploads_queue_url
    }
  }
}

resource "aws_lambda_function" "upload" {
  function_name = "${var.project_name}-upload-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.upload.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST         = var.db_endpoint
      DB_NAME         = var.db_name
      DB_USER         = var.db_user
      DB_SECRET_ARN   = var.db_master_secret_arn
      USAGE_BUCKET    = var.uploads_bucket_name
      USAGE_QUEUE_URL = var.uploads_queue_url
    }
  }
}

resource "aws_lambda_function" "installation_logs" {
  function_name = "${var.project_name}-installation-logs-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.installation_logs.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST         = var.db_endpoint
      DB_NAME         = var.db_name
      DB_USER         = var.db_user
      DB_SECRET_ARN   = var.db_master_secret_arn
      USAGE_BUCKET    = var.uploads_bucket_name
      USAGE_QUEUE_URL = var.uploads_queue_url
    }
  }
}

resource "aws_lambda_function" "upload_to_s3" {
  function_name = "${var.project_name}-upload-to-s3-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.upload_to_s3.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST         = var.db_endpoint
      DB_NAME         = var.db_name
      DB_USER         = var.db_user
      DB_SECRET_ARN   = var.db_master_secret_arn
      USAGE_BUCKET    = var.uploads_bucket_name
      USAGE_QUEUE_URL = var.uploads_queue_url
    }
  }
}

# Heartbeat API endpoint - receives heartbeats and enqueues to SQS
resource "aws_lambda_function" "heartbeat" {
  function_name = "${var.project_name}-heartbeat-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 60
  handler = "agent_api.handlers.heartbeat.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST             = var.db_endpoint
      DB_NAME             = var.db_name
      DB_USER             = var.db_user
      DB_SECRET_ARN       = var.db_master_secret_arn
      HEARTBEAT_QUEUE_URL = var.heartbeats_queue_url
    }
  }
}

# Heartbeat processor - triggered by SQS to update device last_seen_at_utc
resource "aws_lambda_function" "heartbeat_processor" {
  function_name = "${var.project_name}-heartbeat-processor-${var.environment}"

  role    = aws_iam_role.lambda_role.arn
  runtime = "python3.12"
  timeout = 30
  handler = "agent_api.handlers.heartbeat_processor.handler"

  s3_bucket = var.lambda_artifacts_bucket_name
  s3_key    = var.lambda_artifacts_key

  environment {
    variables = {
      DB_HOST       = var.db_endpoint
      DB_NAME       = var.db_name
      DB_USER       = var.db_user
      DB_SECRET_ARN = var.db_master_secret_arn
    }
  }
}

resource "aws_apigatewayv2_integration" "enrollment_tokens" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.enrollment_tokens.invoke_arn
}

resource "aws_apigatewayv2_integration" "devices_register" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.devices_register.invoke_arn
}

resource "aws_apigatewayv2_integration" "upload" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.upload.invoke_arn
}

resource "aws_apigatewayv2_integration" "installation_logs" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.installation_logs.invoke_arn
}

resource "aws_apigatewayv2_integration" "heartbeat" {
  api_id           = aws_apigatewayv2_api.http.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.heartbeat.invoke_arn
}

resource "aws_apigatewayv2_route" "enrollment_tokens" {
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = "POST /v1/enrollment-tokens"
  target             = "integrations/${aws_apigatewayv2_integration.enrollment_tokens.id}"
  authorization_type = local.enrollment_tokens_auth_type
  authorizer_id      = local.enrollment_tokens_authorizer_id
}

resource "aws_apigatewayv2_route" "enrollment_tokens_list" {
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = "GET /v1/enrollment-tokens"
  target             = "integrations/${aws_apigatewayv2_integration.enrollment_tokens.id}"
  authorization_type = local.enrollment_tokens_auth_type
  authorizer_id      = local.enrollment_tokens_authorizer_id
}

resource "aws_apigatewayv2_route" "enrollment_tokens_get" {
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = "GET /v1/enrollment-tokens/{token_id}"
  target             = "integrations/${aws_apigatewayv2_integration.enrollment_tokens.id}"
  authorization_type = local.enrollment_tokens_auth_type
  authorizer_id      = local.enrollment_tokens_authorizer_id
}

resource "aws_apigatewayv2_route" "enrollment_tokens_revoke" {
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = "POST /v1/enrollment-tokens/{token_id}/revoke"
  target             = "integrations/${aws_apigatewayv2_integration.enrollment_tokens.id}"
  authorization_type = local.enrollment_tokens_auth_type
  authorizer_id      = local.enrollment_tokens_authorizer_id
}

resource "aws_apigatewayv2_route" "devices_register" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /v1/devices/register"
  target    = "integrations/${aws_apigatewayv2_integration.devices_register.id}"
}

resource "aws_apigatewayv2_route" "upload" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /v1/upload"
  target    = "integrations/${aws_apigatewayv2_integration.upload.id}"
}

resource "aws_apigatewayv2_route" "installation_logs_presigned_url" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /v1/installation-logs/presigned-url"
  target    = "integrations/${aws_apigatewayv2_integration.installation_logs.id}"
}

resource "aws_apigatewayv2_route" "heartbeat" {
  api_id    = aws_apigatewayv2_api.http.id
  route_key = "POST /v1/heartbeat"
  target    = "integrations/${aws_apigatewayv2_integration.heartbeat.id}"
}

resource "aws_lambda_permission" "api_enrollment_tokens" {
  statement_id  = "AllowAPIGatewayInvokeEnrollmentTokens"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.enrollment_tokens.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

resource "aws_lambda_permission" "api_devices_register" {
  statement_id  = "AllowAPIGatewayInvokeDevicesRegister"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.devices_register.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

resource "aws_lambda_permission" "api_upload" {
  statement_id  = "AllowAPIGatewayInvokeUpload"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.upload.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

resource "aws_lambda_permission" "api_installation_logs" {
  statement_id  = "AllowAPIGatewayInvokeInstallationLogs"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.installation_logs.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

resource "aws_lambda_permission" "api_heartbeat" {
  statement_id  = "AllowAPIGatewayInvokeHeartbeat"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.heartbeat.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/*/*"
}

resource "aws_lambda_event_source_mapping" "upload_to_s3_sqs" {
  event_source_arn = var.uploads_queue_arn
  function_name    = aws_lambda_function.upload_to_s3.arn
}

resource "aws_lambda_event_source_mapping" "heartbeat_processor_sqs" {
  event_source_arn                   = var.heartbeats_queue_arn
  function_name                      = aws_lambda_function.heartbeat_processor.arn
  batch_size                         = 10
  function_response_types            = ["ReportBatchItemFailures"]
}

moved {
  from = aws_lambda_function.usage_to_s3
  to   = aws_lambda_function.upload_to_s3
}

moved {
  from = aws_lambda_event_source_mapping.usage_to_s3_sqs
  to   = aws_lambda_event_source_mapping.upload_to_s3_sqs
}

output "api_endpoint" {
  value = aws_apigatewayv2_api.http.api_endpoint
}