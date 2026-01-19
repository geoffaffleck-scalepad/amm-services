locals {
  enrollment_tokens_jwt_issuer = (
    var.enrollment_tokens_jwt_issuer != ""
    ? var.enrollment_tokens_jwt_issuer
    : var.cognito_issuer
  )

  enrollment_tokens_jwt_audience = (
    var.enrollment_tokens_jwt_audience != ""
    ? var.enrollment_tokens_jwt_audience
    : (
      var.cognito_audience != ""
      ? var.cognito_audience
      : var.cognito_app_client_id
    )
  )
}

module "agent_rds" {
  source = "../../../modules/ingestion-api/stateful/rds"

  project_name = var.project_name
  environment  = var.environment
}

module "uploads_s3" {
  source = "../../../modules/ingestion-api/stateful/s3_uploads"

  project_name = var.project_name
  environment  = var.environment
}

module "uploads_sqs" {
  source = "../../../modules/ingestion-api/stateful/sqs_uploads"

  project_name = var.project_name
  environment  = var.environment
}

module "heartbeats_sqs" {
  source = "../../../modules/ingestion-api/stateful/sqs_heartbeats"

  project_name = var.project_name
  environment  = var.environment
}

module "upload_ingest_ecr" {
  source = "../../../modules/ingestion-api/stateful/ecr_upload_ingest"

  project_name = var.project_name
  environment  = var.environment
}

module "lambda_artifacts" {
  source = "../../../modules/ingestion-api/stateful/s3_lambda_artifacts"

  project_name = var.project_name
  environment  = var.environment
}

module "agent_api" {
  source = "../../../modules/ingestion-api/stateless/agent_api"

  project_name         = var.project_name
  environment          = var.environment
  uploads_bucket_name  = module.uploads_s3.bucket_name
  uploads_queue_url    = module.uploads_sqs.queue_url
  uploads_queue_arn    = module.uploads_sqs.queue_arn
  heartbeats_queue_url = module.heartbeats_sqs.queue_url
  heartbeats_queue_arn = module.heartbeats_sqs.queue_arn
  db_endpoint          = module.agent_rds.db_endpoint
  db_name              = module.agent_rds.db_name
  db_user              = module.agent_rds.db_user
  db_master_secret_arn = module.agent_rds.db_master_secret_arn

  enrollment_tokens_jwt_issuer   = local.enrollment_tokens_jwt_issuer
  enrollment_tokens_jwt_audience = local.enrollment_tokens_jwt_audience

  # Lambda code is deployed out-of-band (CI) by uploading to S3 and updating function code.
  # Terraform still needs these fields for function creation/updates, but we keep them stable.
  lambda_artifacts_bucket_name = module.lambda_artifacts.bucket_name
  lambda_artifacts_key         = "agent-api/${var.environment}/agent_api.zip"
}

module "upload_ingest_ecs" {
  source = "../../../modules/ingestion-api/stateless/ecs_upload_ingest"

  project_name         = var.project_name
  environment          = var.environment
  uploads_bucket_name  = module.uploads_s3.bucket_name
  uploads_queue_url    = module.uploads_sqs.queue_url
  db_endpoint          = module.agent_rds.db_endpoint
  db_name              = module.agent_rds.db_name
  db_user              = module.agent_rds.db_user
  db_master_secret_arn = module.agent_rds.db_master_secret_arn
}
