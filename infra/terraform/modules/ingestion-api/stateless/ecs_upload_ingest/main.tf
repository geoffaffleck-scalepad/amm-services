data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  # Allow any revision of this family.
  upload_ingest_task_definition_arn_pattern = "arn:aws:ecs:${data.aws_region.current.id}:${data.aws_caller_identity.current.account_id}:task-definition/${aws_ecs_task_definition.upload_ingest.family}:*"
}

# CloudWatch Logs group for ECS ingest tasks
resource "aws_cloudwatch_log_group" "upload_ingest" {
  name              = "/ecs/${var.project_name}-upload-ingest-${var.environment}"
  retention_in_days = 30

  tags = {
    Name        = "${var.project_name}-upload-ingest-${var.environment}"
    Environment = var.environment
  }
}

# Default VPC networking for Fargate tasks (dev)
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

data "aws_security_group" "default" {
  filter {
    name   = "group-name"
    values = ["default"]
  }
  vpc_id = data.aws_vpc.default.id
}

resource "aws_ecs_cluster" "this" {
  name = "${var.project_name}-upload-ingest-${var.environment}"
}

resource "aws_iam_role" "task_execution" {
  name = "${var.project_name}-upload-ingest-exec-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "task_execution_basic" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "task_role" {
  name = "${var.project_name}-upload-ingest-task-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "ecs-tasks.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy" "task_access" {
  name = "${var.project_name}-upload-ingest-access-${var.environment}"
  role = aws_iam_role.task_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:ListBucket"
        ]
        Resource = [
          "arn:aws:s3:::${var.uploads_bucket_name}",
          "arn:aws:s3:::${var.uploads_bucket_name}/*"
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
      }
    ]
  })
}

resource "aws_ecs_task_definition" "upload_ingest" {
  family                   = "${var.project_name}-upload-ingest-${var.environment}"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "512"
  memory                   = "1024"

  # CI/CD registers new revisions to update the container image.
  # Terraform should not fight those changes (and accidentally roll back images)
  # when applying unrelated infra updates.
  lifecycle {
    ignore_changes = [container_definitions]
  }

  execution_role_arn = aws_iam_role.task_execution.arn
  task_role_arn      = aws_iam_role.task_role.arn

  container_definitions = jsonencode([
    {
      name      = "upload-ingest"
      image     = "REPLACE_WITH_ECR_IMAGE_URI"
      essential = true
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.upload_ingest.name
          awslogs-region        = data.aws_region.current.id
          awslogs-stream-prefix = "upload-ingest"
        }
      }
      environment = [
        { name = "AWS_REGION", value = data.aws_region.current.id },
        { name = "USAGE_BUCKET", value = var.uploads_bucket_name },
        { name = "USAGE_QUEUE_URL", value = var.uploads_queue_url },
        { name = "DB_HOST", value = var.db_endpoint },
        { name = "DB_NAME", value = var.db_name },
        { name = "DB_USER", value = var.db_user },
        { name = "DB_SECRET_ARN", value = var.db_master_secret_arn }
      ]
    }
  ])
}

resource "aws_ecs_service" "upload_ingest" {
  count           = 0
  name            = "${var.project_name}-upload-ingest-${var.environment}"
  cluster         = aws_ecs_cluster.this.id
  task_definition = aws_ecs_task_definition.upload_ingest.arn
  desired_count   = 0

  launch_type = "FARGATE"

  network_configuration {
    subnets         = data.aws_subnets.default.ids
    security_groups = [data.aws_security_group.default.id]
  }
}

# EventBridge Scheduler role to run the ECS ingest task once per day.
resource "aws_iam_role" "scheduler_role" {
  name = "${var.project_name}-upload-ingest-scheduler-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "scheduler.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_role_policy" "scheduler_run_task" {
  name = "${var.project_name}-upload-ingest-scheduler-policy-${var.environment}"
  role = aws_iam_role.scheduler_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ecs:RunTask"
        ]
        Resource = local.upload_ingest_task_definition_arn_pattern
      },
      {
        Effect = "Allow"
        Action = [
          "iam:PassRole"
        ]
        Resource = [
          aws_iam_role.task_role.arn,
          aws_iam_role.task_execution.arn
        ]
      }
    ]
  })
}

resource "aws_scheduler_schedule" "upload_ingest_daily" {
  name = "${var.project_name}-upload-ingest-daily-${var.environment}"

  # CI/CD updates the task definition revision that the schedule runs.
  # Terraform should not roll that back to an older revision.
  lifecycle {
    ignore_changes = [target[0].ecs_parameters[0].task_definition_arn]
  }

  flexible_time_window {
    mode = "OFF"
  }

  # Run once per day at 06:00 UTC. The worker defaults to processing
  # yesterday's ingest_date when TARGET_INGEST_DATE is unset.
  schedule_expression = "cron(0 6 * * ? *)"

  target {
    arn      = aws_ecs_cluster.this.arn
    role_arn = aws_iam_role.scheduler_role.arn

    retry_policy {
      maximum_retry_attempts = 1
    }

    ecs_parameters {
      task_definition_arn = aws_ecs_task_definition.upload_ingest.arn
      launch_type         = "FARGATE"
      network_configuration {
        assign_public_ip = true
        subnets          = data.aws_subnets.default.ids
        security_groups  = [data.aws_security_group.default.id]
      }
    }
  }
}

moved {
  from = aws_cloudwatch_log_group.usage_ingest
  to   = aws_cloudwatch_log_group.upload_ingest
}

moved {
  from = aws_ecs_task_definition.usage_ingest
  to   = aws_ecs_task_definition.upload_ingest
}

moved {
  from = aws_ecs_service.usage_ingest
  to   = aws_ecs_service.upload_ingest
}

moved {
  from = aws_scheduler_schedule.usage_ingest_daily
  to   = aws_scheduler_schedule.upload_ingest_daily
}
