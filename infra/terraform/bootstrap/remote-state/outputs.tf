output "bucket_name" {
  value       = aws_s3_bucket.tf_state.bucket
  description = "S3 bucket name used for Terraform remote state."
}

output "lock_table_name" {
  value       = aws_dynamodb_table.tf_locks.name
  description = "DynamoDB table name used for Terraform state locking."
}

