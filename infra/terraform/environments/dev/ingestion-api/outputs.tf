output "github_ci_role_arn" {
  description = "ARN of the GitHub Actions OIDC CI role (set as the GitHub secret AWS_OIDC_ROLE_ARN for deploy workflows)"
  value       = aws_iam_role.github_ci.arn
}

output "uploads_bucket_name" {
  description = "S3 bucket used for uploads"
  value       = module.uploads_s3.bucket_name
}
