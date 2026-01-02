terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = ">= 3.5"
    }
  }
}

provider "aws" {
  region = var.aws_region

  # Optionally pin to a specific AWS CLI profile (for SSO).
  # When aws_profile is empty, the default credential chain is used.
  profile = var.aws_profile != "" ? var.aws_profile : null

  # Ensure we only ever operate against the expected account.
  allowed_account_ids = [var.aws_account_id]

  dynamic "assume_role" {
    for_each = length(var.aws_assume_role_arn) > 0 ? [1] : []
    content {
      role_arn = var.aws_assume_role_arn
    }
  }
}
