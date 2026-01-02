data "aws_caller_identity" "current" {}

locals {
  github_oidc_provider_arn_effective = length(var.github_oidc_provider_arn) > 0 ? var.github_oidc_provider_arn : "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/token.actions.githubusercontent.com"
  github_owner_variants              = distinct([var.github_owner, lower(var.github_owner)])
  # GitHub's OIDC `sub` differs depending on job context. This repo uses
  # branch-based deployments and GitHub "environments", so we allow both:
  # - repo:OWNER/REPO:ref:refs/heads/<branch>
  # - repo:OWNER/REPO:environment:<environment>
  #
  # To reduce future churn (and avoid brittle trust policy mismatches),
  # we allow any branch and any environment, but still restrict to this repo.
  github_actions_allowed_subs = distinct(flatten([
    for owner in local.github_owner_variants : [
      "repo:${owner}/${var.github_repo}:ref:refs/heads/*",
      "repo:${owner}/${var.github_repo}:ref:refs/tags/*",
      "repo:${owner}/${var.github_repo}:environment:*",
      "repo:${owner}/${var.github_repo}:pull_request",
    ]
  ]))
}

data "aws_iam_policy_document" "github_actions_assume_role" {
  statement {
    sid    = "GitHubActionsAssumeRoleWithWebIdentity"
    effect = "Allow"
    # GitHub's configure-aws-credentials commonly applies session tags.
    # Allow TagSession so AssumeRoleWithWebIdentity doesn't get rejected.
    actions = ["sts:AssumeRoleWithWebIdentity", "sts:TagSession"]

    principals {
      type        = "Federated"
      identifiers = [local.github_oidc_provider_arn_effective]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.github_actions_allowed_subs
    }
  }
}

resource "aws_iam_role" "github_actions_deploy" {
  name               = var.github_actions_role_name
  assume_role_policy = data.aws_iam_policy_document.github_actions_assume_role.json
}

locals {
  ecr_repository_arn = "arn:aws:ecr:${var.aws_region}:${data.aws_caller_identity.current.account_id}:repository/${var.ecr_repository_name}"
}

data "aws_iam_policy_document" "github_actions_deploy" {
  statement {
    sid       = "ECRAuth"
    effect    = "Allow"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid    = "ECRPushPull"
    effect = "Allow"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:DescribeRepositories",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:ListImages",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [local.ecr_repository_arn]
  }

  statement {
    sid    = "ECSReadWrite"
    effect = "Allow"
    actions = [
      "ecs:DescribeServices",
      "ecs:UpdateService",
    ]
    resources = [aws_ecs_service.api.id]
  }

  statement {
    sid    = "ECSRegisterTaskDefinition"
    effect = "Allow"
    actions = [
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"]
  }

  statement {
    sid     = "PassTaskRoles"
    effect  = "Allow"
    actions = ["iam:PassRole"]
    resources = [
      aws_iam_role.task_execution.arn,
      aws_iam_role.task.arn,
    ]
  }
}

resource "aws_iam_policy" "github_actions_deploy" {
  name   = "${var.github_actions_role_name}-policy"
  policy = data.aws_iam_policy_document.github_actions_deploy.json
}

resource "aws_iam_role_policy_attachment" "github_actions_deploy" {
  role       = aws_iam_role.github_actions_deploy.name
  policy_arn = aws_iam_policy.github_actions_deploy.arn
}
