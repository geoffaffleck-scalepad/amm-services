#!/usr/bin/env bash
set -euo pipefail

echo "[localstack-init] Creating SQS queues and S3 bucket..."

# Usage pipeline
awslocal sqs create-queue --queue-name local-usage-queue
awslocal s3 mb s3://local-usage-bucket || true

# Heartbeat pipeline
awslocal sqs create-queue --queue-name local-heartbeat-queue

echo "[localstack-init] Done."
