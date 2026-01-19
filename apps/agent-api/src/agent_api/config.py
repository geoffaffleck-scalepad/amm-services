import json
import os
from dataclasses import dataclass

import boto3


class ConfigError(RuntimeError):
    pass


def _require_env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise ConfigError(f"Missing required environment variable: {name}")
    return value


@dataclass
class DatabaseConfig:
    host: str
    port: int
    name: str
    user: str
    password: str


@dataclass
class AwsConfig:
    region: str
    usage_bucket: str
    usage_queue_url: str
    sqs_endpoint_url: str | None
    s3_endpoint_url: str | None
    enrollment_logs_bucket: str | None  # Optional bucket for enrollment error logs


def _load_db_config_from_secret(secret_arn: str) -> DatabaseConfig:
    """Load database connection settings from an RDS-managed Secrets Manager secret."""
    # Use the Lambda/AWS environment region if available.
    region = (
        os.environ.get("AWS_REGION")
        or os.environ.get("AWS_DEFAULT_REGION")
        or "us-east-2"
    )
    session = boto3.session.Session(region_name=region)
    client = session.client("secretsmanager")

    resp = client.get_secret_value(SecretId=secret_arn)
    secret_str = resp.get("SecretString")
    if not secret_str:
        raise RuntimeError(f"Secret {secret_arn} has no SecretString")

    data = json.loads(secret_str)

    # RDS-managed secrets typically include host/port/dbname/username/password, but the exact
    # shape can vary. We treat host/name/port as optional and fall back to environment variables,
    # while password must be present in the secret.
    host = data.get("host") or os.environ.get("DB_HOST")
    if not host:
        raise RuntimeError(
            f"Secret {secret_arn} did not contain 'host' and DB_HOST env var is not set"
        )

    name = (
        data.get("dbname")
        or data.get("dbName")
        or os.environ.get("DB_NAME", "postgres")
    )
    port = int(data.get("port") or os.environ.get("DB_PORT", 5432))
    user = data.get("username") or os.environ.get("DB_USER")
    if not user:
        raise RuntimeError(
            f"Secret {secret_arn} did not contain 'username' and DB_USER env var is not set"
        )

    password = data.get("password")
    if not password:
        raise RuntimeError(f"Secret {secret_arn} did not contain 'password'")

    return DatabaseConfig(
        host=host,
        port=port,
        name=name,
        user=user,
        password=password,
    )


def load_db_config() -> DatabaseConfig:
    """Load database configuration.

    In AWS, if DB_SECRET_ARN is set, use the RDS-managed secret. Otherwise, fall back
    to environment variables, which is convenient for local development.
    """
    secret_arn = os.environ.get("DB_SECRET_ARN")
    if secret_arn:
        return _load_db_config_from_secret(secret_arn)

    return DatabaseConfig(
        host=_require_env("DB_HOST"),
        port=int(os.environ.get("DB_PORT", "5432")),
        name=_require_env("DB_NAME"),
        user=_require_env("DB_USER"),
        password=_require_env("DB_PASSWORD"),
    )


def load_aws_config() -> AwsConfig:
    return AwsConfig(
        region=os.environ.get("AWS_REGION", "us-east-2"),
        usage_bucket=_require_env("USAGE_BUCKET"),
        usage_queue_url=_require_env("USAGE_QUEUE_URL"),
        sqs_endpoint_url=os.environ.get("SQS_ENDPOINT_URL"),
        s3_endpoint_url=os.environ.get("S3_ENDPOINT_URL"),
        # Optional: defaults to usage_bucket if not set
        enrollment_logs_bucket=os.environ.get("ENROLLMENT_LOGS_BUCKET"),
    )
