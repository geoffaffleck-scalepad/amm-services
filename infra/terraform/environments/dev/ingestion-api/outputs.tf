output "uploads_bucket_name" {
  description = "S3 bucket used for uploads"
  value       = module.uploads_s3.bucket_name
}
