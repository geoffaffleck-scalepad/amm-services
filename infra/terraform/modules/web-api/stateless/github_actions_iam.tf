data "aws_caller_identity" "current" {}

locals {
  github_oidc_provider_arn_effective = (
    length(var.github_oidc_provider_arn) > 0
    ? var.github_oidc_provider_arn
    : try(
      aws_iam_openid_connect_provider.github_actions[0].arn,
      "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/token.actions.githubusercontent.com",
    )
  )
  github_owner_variants     = distinct([var.github_owner, lower(var.github_owner)])
  github_repos_effective    = length(var.github_repos) > 0 ? var.github_repos : [var.github_repo]
  github_branches_effective = length(var.github_branches) > 0 ? var.github_branches : [var.github_branch]
  deploy_web_s3_bucket_arns = [for b in var.deploy_web_s3_bucket_names : "arn:aws:s3:::${b}"]
  deploy_web_s3_object_arns = [for b in var.deploy_web_s3_bucket_names : "arn:aws:s3:::${b}/*"]
  deploy_web_cloudfront_distribution_arns = [
    for id in var.deploy_web_cloudfront_distribution_ids :
    "arn:aws:cloudfront::${data.aws_caller_identity.current.account_id}:distribution/${id}"
  ]
  agent_downloads_s3_bucket_arns = [for b in var.agent_downloads_s3_bucket_names : "arn:aws:s3:::${b}"]
  agent_downloads_s3_object_arns = [for b in var.agent_downloads_s3_bucket_names : "arn:aws:s3:::${b}/agent/*"]
  github_branches_by_repo = {
    for repo in local.github_repos_effective : repo => (
      length(lookup(var.github_repo_branches, repo, [])) > 0
      ? lookup(var.github_repo_branches, repo, [])
      : local.github_branches_effective
    )
  }
  # GitHub's OIDC `sub` differs depending on job context. This repo uses
  # branch-based deployments and GitHub "environments", so we allow both:
  # - repo:OWNER/REPO:ref:refs/heads/<branch>
  # - repo:OWNER/REPO:environment:<environment>
  #
  # We restrict refs to configured branches, but allow any environment name
  # (workflow-managed) while still restricting to the allowed repos.
  github_actions_allowed_subs = distinct(flatten([
    for owner in local.github_owner_variants : [
      for repo in local.github_repos_effective : concat(
        [for branch in local.github_branches_by_repo[repo] : "repo:${owner}/${repo}:ref:refs/heads/${branch}"],
        [
          "repo:${owner}/${repo}:ref:refs/tags/*",
          "repo:${owner}/${repo}:environment:*",
          "repo:${owner}/${repo}:pull_request",
        ],
      )
    ]
  ]))
}

resource "aws_iam_openid_connect_provider" "github_actions" {
  count = var.create_github_oidc_provider ? 1 : 0

  url = "https://token.actions.githubusercontent.com"

  client_id_list = ["sts.amazonaws.com"]

  # Current GitHub Actions root CA thumbprint. If AWS adds managed thumbprints
  # in the future, this can be simplified.
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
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

  dynamic "statement" {
    for_each = length(var.deploy_web_s3_bucket_names) > 0 ? [1] : []
    content {
      sid    = "WebDeployS3List"
      effect = "Allow"
      actions = [
        "s3:GetBucketLocation",
        "s3:ListBucket",
        "s3:ListBucketMultipartUploads",
      ]
      resources = local.deploy_web_s3_bucket_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.deploy_web_s3_bucket_names) > 0 ? [1] : []
    content {
      sid    = "WebDeployS3Objects"
      effect = "Allow"
      actions = [
        "s3:AbortMultipartUpload",
        "s3:DeleteObject",
        "s3:DeleteObjectVersion",
        "s3:GetObject",
        "s3:ListMultipartUploadParts",
        "s3:PutObject",
      ]
      resources = local.deploy_web_s3_object_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.deploy_web_cloudfront_distribution_ids) > 0 ? [1] : []
    content {
      sid       = "WebDeployCloudFrontInvalidation"
      effect    = "Allow"
      actions   = ["cloudfront:CreateInvalidation"]
      resources = local.deploy_web_cloudfront_distribution_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.agent_downloads_s3_bucket_names) > 0 ? [1] : []
    content {
      sid    = "AgentDownloadsS3List"
      effect = "Allow"
      actions = [
        "s3:GetBucketLocation",
        "s3:ListBucket",
        "s3:ListBucketMultipartUploads",
      ]
      resources = local.agent_downloads_s3_bucket_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.agent_downloads_s3_bucket_names) > 0 ? [1] : []
    content {
      sid    = "AgentDownloadsS3Write"
      effect = "Allow"
      actions = [
        "s3:AbortMultipartUpload",
        "s3:ListMultipartUploadParts",
        "s3:PutObject",
      ]
      resources = local.agent_downloads_s3_object_arns
    }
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
    sid    = "LambdaDeployFromS3"
    effect = "Allow"
    actions = [
      "lambda:GetFunction",
      "lambda:UpdateFunctionCode",
    ]
    resources = [
      "arn:aws:lambda:${var.aws_region}:${data.aws_caller_identity.current.account_id}:function:scalepad-agent-api-*",
    ]
  }

  statement {
    sid    = "LambdaArtifactsUpload"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      # Required for `aws lambda update-function-code` when using `--s3-object-version`.
      "s3:GetObject",
      "s3:GetObjectVersion",
    ]
    resources = [
      "arn:aws:s3:::scalepad-agent-api-lambda-artifacts-*-${var.aws_region}/agent-api/*/agent_api.zip",
    ]
  }

  statement {
    sid    = "UploadIngestSchedulerUpdate"
    effect = "Allow"
    actions = [
      "scheduler:GetSchedule",
      "scheduler:UpdateSchedule",
    ]
    resources = [
      "arn:aws:scheduler:${var.aws_region}:${data.aws_caller_identity.current.account_id}:schedule/default/scalepad-agent-api-upload-ingest-daily-*",
    ]
  }

  statement {
    sid     = "PassTaskRoles"
    effect  = "Allow"
    actions = ["iam:PassRole"]
    resources = [
      aws_iam_role.task_execution.arn,
      aws_iam_role.task.arn,
      "arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/scalepad-agent-api-upload-ingest-exec-*",
      "arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/scalepad-agent-api-upload-ingest-task-*",
      "arn:aws:iam::${data.aws_caller_identity.current.account_id}:role/scalepad-agent-api-upload-ingest-scheduler-*",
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
