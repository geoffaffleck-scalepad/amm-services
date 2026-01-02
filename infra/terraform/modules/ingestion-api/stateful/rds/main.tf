data "aws_vpc" "default" {
  default = true
}

resource "aws_security_group" "db_public" {
  name        = "${var.project_name}-${var.environment}-db-public"
  description = "Public access (5432) for ${var.project_name} (${var.environment})"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "Postgres from developer IP and Lambda (dev)"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    # For local development we allow both the developer's IP and
    # 0.0.0.0/0 so that public Lambdas can reach the instance.
    # Tighten this to a VPC-only SG in production.
    cidr_blocks = [
      "108.180.217.183/32",
      "0.0.0.0/0",
    ]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-db-public"
    Environment = var.environment
  }
}

resource "aws_db_instance" "this" {
  # Stable, human-friendly identifier: scalepad-agent-{env}
  identifier = "scalepad-agent-${var.environment}"

  engine = "postgres"
  # Use the latest available Postgres 16 minor version in this region.
  # Leaving engine_version as major only avoids invalid minor-version errors.
  engine_version = "16"

  instance_class = "db.t4g.micro"

  allocated_storage     = 20
  max_allocated_storage = 100

  db_name  = "agent_usage"
  username = "agent_app"

  # Let RDS manage the master user password in Secrets Manager.
  manage_master_user_password = true

  skip_final_snapshot    = true
  publicly_accessible    = true
  vpc_security_group_ids = [aws_security_group.db_public.id]

  tags = {
    Name        = "${var.project_name}-${var.environment}-usage-db"
    Environment = var.environment
  }
}

output "db_endpoint" {
  value = aws_db_instance.this.address
}

output "db_name" {
  value = aws_db_instance.this.db_name
}

output "db_user" {
  value = aws_db_instance.this.username
}

output "db_master_secret_arn" {
  # When manage_master_user_password = true, AWS creates and manages a secret for us.
  value = aws_db_instance.this.master_user_secret[0].secret_arn
}
