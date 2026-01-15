import logging
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any

from ..aws_clients import get_aws_config, get_s3_client
from ..db import get_connection
from ..domain.auth import AuthError, resolve_enrollment_token
from ..logging_config import configure_logging
from ..utils import (
    LambdaEvent,
    LambdaResponse,
    error_response,
    get_authorization_token,
    get_request_method,
    get_request_path,
    json_response,
    parse_json_body,
)

configure_logging()
logger = logging.getLogger(__name__)


def _handle_presigned_url(event: LambdaEvent) -> LambdaResponse:
    """POST /v1/installation-logs/presigned-url

    Authorization: Bearer <enrollment_token>
    """
    auth_token = get_authorization_token(event)
    if not auth_token:
        return error_response(HTTPStatus.UNAUTHORIZED, "Missing Authorization header")

    try:
        body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    device_name = body.get("device_name")
    username = body.get("username")
    file_name = body.get("file_name")

    if not device_name or not username or not file_name:
        return error_response(
            HTTPStatus.BAD_REQUEST, "device_name, username, and file_name are required"
        )

    now = datetime.now(timezone.utc)

    with get_connection() as conn, conn.cursor() as cur:
        try:
            enrollment = resolve_enrollment_token(cur, auth_token, now=now)
        except AuthError as exc:
            logger.info("[installation_logs] Enrollment token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)

        tenant_id = enrollment.tenant_id
        partner_id = enrollment.partner_id

        # S3 partitioning: /tenantId/partnerId/deviceName/username/fileName
        s3_key = f"{tenant_id}/{partner_id}/{device_name}/{username}/{file_name}"

        aws_cfg = get_aws_config()
        s3_client = get_s3_client()

        try:
            # Generate a presigned URL for a PUT operation to allow the client to upload the file.
            presigned_url = s3_client.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": aws_cfg.usage_bucket,
                    "Key": s3_key,
                },
                ExpiresIn=3600, 
            )
        except Exception:
            logger.exception("[installation_logs] Error generating presigned URL")
            return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, "Error generating upload URL")

        return json_response(
            HTTPStatus.OK,
            {
                "url": presigned_url,
                "key": s3_key,
            },
        )


def handler(event: LambdaEvent, _context: Any) -> LambdaResponse:
    method = get_request_method(event)
    path = get_request_path(event)

    if method == "POST" and path.rstrip("/") == "/v1/installation-logs/presigned-url":
        return _handle_presigned_url(event)

    return error_response(HTTPStatus.NOT_FOUND, "Not found")