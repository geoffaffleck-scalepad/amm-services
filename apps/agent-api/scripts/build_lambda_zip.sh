#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "Building Lambda artifact into dist/agent_api.zip using Linux container..."

rm -rf .lambda_build
mkdir -p .lambda_build
mkdir -p dist

docker run --rm --platform linux/amd64 \
  -v "${ROOT_DIR}:/var/task" \
  -w /var/task \
  python:3.12-slim \
  bash -lc '
    set -euo pipefail
    apt-get update -y >/dev/null 2>&1
    apt-get install -y zip >/dev/null 2>&1
    rm -rf .lambda_build/build
    mkdir -p .lambda_build/build
    pip install --no-cache-dir --upgrade pip
    pip install --no-cache-dir -r requirements.lambda.txt -t .lambda_build/build
    cp -R src/agent_api .lambda_build/build/agent_api
    cd .lambda_build/build
    zip -r /var/task/dist/agent_api.zip .
  '

echo "Lambda artifact written to dist/agent_api.zip (Linux/amd64 build)"
