from typing import Any, Dict

import boto3

from .config import AwsConfig, load_aws_config

_aws_cfg: AwsConfig | None = None
_sqs_client: Any | None = None
_s3_client: Any | None = None


def get_aws_config() -> AwsConfig:
    global _aws_cfg
    if _aws_cfg is None:
        _aws_cfg = load_aws_config()
    return _aws_cfg


def get_sqs_client():
    global _sqs_client
    if _sqs_client is None:
        aws_cfg = get_aws_config()
        client_kwargs: Dict[str, Any] = {"region_name": aws_cfg.region}
        if aws_cfg.sqs_endpoint_url:
            client_kwargs["endpoint_url"] = aws_cfg.sqs_endpoint_url
        _sqs_client = boto3.client("sqs", **client_kwargs)
    return _sqs_client


def get_s3_client():
    global _s3_client
    if _s3_client is None:
        aws_cfg = get_aws_config()
        client_kwargs: Dict[str, Any] = {"region_name": aws_cfg.region}
        if aws_cfg.s3_endpoint_url:
            client_kwargs["endpoint_url"] = aws_cfg.s3_endpoint_url
        _s3_client = boto3.client("s3", **client_kwargs)
    return _s3_client
