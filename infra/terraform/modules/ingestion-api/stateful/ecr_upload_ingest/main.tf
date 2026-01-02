resource "aws_ecr_repository" "upload_ingest" {
  name         = "${var.project_name}-upload-ingest"
  force_delete = true

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Name        = "${var.project_name}-upload-ingest-${var.environment}"
    Environment = var.environment
  }
}

moved {
  from = aws_ecr_repository.usage_ingest
  to   = aws_ecr_repository.upload_ingest
}
