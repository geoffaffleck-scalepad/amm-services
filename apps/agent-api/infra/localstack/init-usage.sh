#!/usr/bin/env bash
set -euo pipefail

echo "[localstack-init] Creating SQS queue and S3 bucket for usage pipeline..."

awslocal sqs create-queue --queue-name local-usage-queue
awslocal s3 mb s3://local-usage-bucket || true

echo "[localstack-init] Done."

