variable "project_name" {
  type        = string
  description = "Name of the project (used for resource naming)."
}

variable "environment" {
  type        = string
  description = "Environment name (e.g., dev, staging, prod)."
}
