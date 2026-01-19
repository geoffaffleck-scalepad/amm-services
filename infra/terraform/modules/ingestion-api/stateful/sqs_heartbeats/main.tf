resource "aws_sqs_queue" "heartbeats_dlq" {
  name = "${var.project_name}-heartbeats-dlq-${var.environment}"

  # Keep failed messages for analysis for up to 14 days.
  message_retention_seconds = 1209600

  tags = {
    Name        = "${var.project_name}-heartbeats-dlq-${var.environment}"
    Environment = var.environment
  }
}

resource "aws_sqs_queue" "heartbeats" {
  name = "${var.project_name}-heartbeats-${var.environment}"

  # Short visibility timeout since heartbeat processing is fast
  visibility_timeout_seconds = 30
  message_retention_seconds  = 1209600 # 14 days

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.heartbeats_dlq.arn
    maxReceiveCount     = 5
  })

  tags = {
    Name        = "${var.project_name}-heartbeats-${var.environment}"
    Environment = var.environment
  }
}

output "queue_url" {
  value = aws_sqs_queue.heartbeats.id
}

output "queue_arn" {
  value = aws_sqs_queue.heartbeats.arn
}
