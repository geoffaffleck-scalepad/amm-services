##############################
# GitHub Actions OIDC CI Role
##############################

locals {
  github_oidc_subjects = (
    length(var.github_oidc_subjects) > 0
    ? var.github_oidc_subjects
    : ["repo:${var.github_owner}/${var.github_repo}:*"]
  )
}

# OpenID Connect provider for GitHub Actions
resource "aws_iam_openid_connect_provider" "github_actions" {
  url = "https://token.actions.githubusercontent.com"

  client_id_list = ["sts.amazonaws.com"]

  # Current GitHub Actions root CA thumbprint. If AWS adds managed thumbprints
  # in the future, this can be simplified.
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

data "aws_iam_policy_document" "github_actions_assume_role" {
  statement {
    effect = "Allow"

    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github_actions.arn]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.github_oidc_subjects
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "github_ci" {
  name = "${var.project_name}-github-ci"

  assume_role_policy = data.aws_iam_policy_document.github_actions_assume_role.json
}

# TODO: tighten this policy once the exact CI permissions are known.
resource "aws_iam_role_policy_attachment" "github_ci_admin" {
  role       = aws_iam_role.github_ci.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}
