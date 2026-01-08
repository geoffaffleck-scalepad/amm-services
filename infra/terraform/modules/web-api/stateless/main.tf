locals {
  app_name = var.name_prefix
}

locals {
  ecr_registry              = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com"
  container_image_effective = var.container_image != "" ? var.container_image : "${local.ecr_registry}/${var.ecr_repository_name}:${var.container_image_tag}"
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${local.app_name}"
  retention_in_days = var.log_retention_days
}

resource "aws_ecs_cluster" "this" {
  name = "${local.app_name}-cluster"
}

resource "aws_iam_role" "task_execution" {
  name               = "${local.app_name}-task-exec"
  assume_role_policy = data.aws_iam_policy_document.ecs_task_assume.json
}

data "aws_iam_policy_document" "ecs_task_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy_attachment" "task_execution_ecs" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name = "${local.app_name}-task-exec-secrets"
  role = aws_iam_role.task_execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue"]
        Resource = compact([var.database_url_secret_arn, var.pagination_cursor_secret_arn])
      }
    ]
  })
}

resource "aws_iam_role" "task" {
  name               = "${local.app_name}-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_task_assume.json
}

resource "aws_security_group" "alb" {
  count       = var.existing_alb_listener_arn == "" ? 1 : 0
  name        = "${local.app_name}-alb"
  description = "ALB for ${local.app_name}"
  vpc_id      = var.vpc_id

  dynamic "ingress" {
    for_each = var.enable_http_listener ? [80] : []
    content {
      from_port   = ingress.value
      to_port     = ingress.value
      protocol    = "tcp"
      cidr_blocks = var.allowed_ingress_cidrs
    }
  }

  dynamic "ingress" {
    for_each = var.enable_https_listener ? [443] : []
    content {
      from_port   = ingress.value
      to_port     = ingress.value
      protocol    = "tcp"
      cidr_blocks = var.allowed_ingress_cidrs
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "service" {
  name        = "${local.app_name}-svc"
  description = "ECS service for ${local.app_name}"
  vpc_id      = var.vpc_id

  dynamic "ingress" {
    for_each = var.existing_alb_listener_arn == "" ? [aws_security_group.alb[0].id] : [var.existing_alb_security_group_id]
    content {
      from_port       = var.container_port
      to_port         = var.container_port
      protocol        = "tcp"
      security_groups = [ingress.value]
    }
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_lb" "this" {
  count              = var.existing_alb_listener_arn == "" ? 1 : 0
  name               = "${local.app_name}-alb"
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb[0].id]
  subnets            = var.public_subnet_ids
}

resource "aws_lb_listener" "https" {
  count             = var.existing_alb_listener_arn == "" && var.enable_https_listener ? 1 : 0
  load_balancer_arn = aws_lb.this[0].arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.certificate_arn
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"

  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "application/json"
      message_body = "{\"error\":\"not_found\",\"message\":\"No route\"}"
      status_code  = "404"
    }
  }
}

locals {
  listener_arn_effective = var.existing_alb_listener_arn != "" ? var.existing_alb_listener_arn : (
    var.enable_https_listener ? aws_lb_listener.https[0].arn : aws_lb_listener.http[0].arn
  )
}

resource "aws_lb_listener" "http" {
  count             = var.existing_alb_listener_arn == "" && var.enable_http_listener ? 1 : 0
  load_balancer_arn = aws_lb.this[0].arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "application/json"
      message_body = "{\"error\":\"not_found\",\"message\":\"No route\"}"
      status_code  = "404"
    }
  }
}

resource "aws_lb_target_group" "api" {
  name_prefix = "tg-"
  port        = var.container_port
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  lifecycle {
    create_before_destroy = true
  }

  health_check {
    path                = "/healthz"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 2
  }
}

resource "aws_lb_listener_rule" "api" {
  listener_arn = local.listener_arn_effective
  priority     = 100

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }

  condition {
    path_pattern {
      values = ["/*"]
    }
  }

  dynamic "condition" {
    for_each = length(var.hostnames) > 0 ? [1] : []
    content {
      host_header {
        values = var.hostnames
      }
    }
  }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.app_name}-task"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = tostring(var.cpu)
  memory                   = tostring(var.memory)
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.task.arn

  container_definitions = jsonencode([
    {
      name      = "api"
      image     = local.container_image_effective
      essential = true
      portMappings = [
        {
          containerPort = var.container_port
          protocol      = "tcp"
        }
      ]
      environment = concat(
        [
          { name = "PORT", value = tostring(var.container_port) },
          { name = "TRUST_PROXY", value = "true" },
          { name = "DATABASE_SSL", value = var.database_ssl ? "true" : "false" },
          { name = "COGNITO_ISSUER", value = var.cognito_issuer },
          { name = "COGNITO_AUDIENCE", value = var.cognito_audience },
          { name = "PRIVACY_MIN_GROUP_THRESHOLD", value = tostring(var.privacy_min_group_threshold) },
          { name = "INGESTION_API_BASE_URL", value = var.ingestion_api_base_url }
        ],
        var.db_host != "" ? [{ name = "DB_HOST", value = var.db_host }] : [],
        var.db_name != "" ? [{ name = "DB_NAME", value = var.db_name }] : [],
        var.db_port > 0 ? [{ name = "DB_PORT", value = tostring(var.db_port) }] : [],
        var.agent_releases_manifest_url != "" ? [
          { name = "AGENT_RELEASES_MANIFEST_URL", value = var.agent_releases_manifest_url },
          { name = "AGENT_RELEASES_CACHE_TTL_MS", value = tostring(var.agent_releases_cache_ttl_ms) }
        ] : [],
        var.agent_download_base_url != "" ? [{ name = "AGENT_DOWNLOAD_BASE_URL", value = var.agent_download_base_url }] : [],
      )
      secrets = concat(
        [
          { name = "DATABASE_URL", valueFrom = var.database_url_secret_arn }
        ],
        var.pagination_cursor_secret_arn != "" ? [
          { name = "PAGINATION_CURSOR_SECRET", valueFrom = var.pagination_cursor_secret_arn }
        ] : [],
      )
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = aws_cloudwatch_log_group.api.name
          awslogs-region        = var.aws_region
          awslogs-stream-prefix = "api"
        }
      }
    }
  ])
}

resource "aws_ecs_service" "api" {
  name                              = "${local.app_name}-svc"
  cluster                           = aws_ecs_cluster.this.id
  task_definition                   = aws_ecs_task_definition.api.arn
  desired_count                     = var.desired_count
  launch_type                       = "FARGATE"
  health_check_grace_period_seconds = var.health_check_grace_period_seconds

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.service.id]
    assign_public_ip = var.ecs_assign_public_ip
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = var.container_port
  }

  depends_on = [aws_lb_listener_rule.api]
}
