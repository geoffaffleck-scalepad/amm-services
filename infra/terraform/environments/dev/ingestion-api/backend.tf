terraform {
  backend "s3" {
    bucket         = "scalepad-agent-services-tfstate-851307004142-us-east-2"
    key            = "environments/dev/ingestion-api/terraform.tfstate"
    region         = "us-east-2"
    dynamodb_table = "scalepad-agent-services-tf-locks"
    encrypt        = true
  }
}

