resource "aws_sqs_queue" "uploads_dlq" {
  name = "${var.project_name}-uploads-dlq-${var.environment}"

  # Keep failed messages for analysis for up to 14 days.
  message_retention_seconds = 1209600

  tags = {
    Name        = "${var.project_name}-uploads-dlq-${var.environment}"
    Environment = var.environment
  }
}

resource "aws_sqs_queue" "uploads" {
  name = "${var.project_name}-uploads-${var.environment}"

  visibility_timeout_seconds = 300
  message_retention_seconds  = 1209600 # 14 days

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.uploads_dlq.arn
    maxReceiveCount     = 5
  })

  tags = {
    Name        = "${var.project_name}-uploads-${var.environment}"
    Environment = var.environment
  }
}

output "queue_url" {
  value = aws_sqs_queue.uploads.id
}

output "queue_arn" {
  value = aws_sqs_queue.uploads.arn
}
