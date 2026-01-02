data "aws_region" "current" {}

resource "aws_s3_bucket" "uploads" {
  bucket        = "${var.project_name}-uploads-${var.environment}-${data.aws_region.current.id}"
  force_destroy = var.environment != "prod"

  tags = {
    Name        = "${var.project_name}-uploads-${var.environment}"
    Environment = var.environment
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "uploads" {
  bucket = aws_s3_bucket.uploads.id

  rule {
    id     = "expire-old-uploads"
    status = "Enabled"

    expiration {
      days = 365
    }
  }
}

output "bucket_name" {
  value = aws_s3_bucket.uploads.bucket
}

moved {
  from = aws_s3_bucket.usage
  to   = aws_s3_bucket.uploads
}

moved {
  from = aws_s3_bucket_lifecycle_configuration.usage
  to   = aws_s3_bucket_lifecycle_configuration.uploads
}
