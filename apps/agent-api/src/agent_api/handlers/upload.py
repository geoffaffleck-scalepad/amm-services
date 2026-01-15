import json
import logging
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any

from botocore.exceptions import ClientError

from ..aws_clients import get_aws_config, get_sqs_client
from ..db import get_connection
from ..domain.auth import AuthError, resolve_device_token
from ..logging_config import configure_logging
from ..utils import (
    LambdaEvent,
    LambdaResponse,
    error_response,
    get_authorization_token,
    get_header,
    json_response,
    parse_json_body,
)
from . import upload_to_s3

configure_logging()
logger = logging.getLogger(__name__)


@dataclass
class UploadResponse:
    ok: bool
    received_at_utc: datetime


def _hash_body(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    # Hashing is purely for idempotency conflict detection.
    import hashlib

    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def handler(event: LambdaEvent, _context: Any) -> LambdaResponse:
    """POST /v1/upload

    Authorization: Bearer <device_token>
    """
    aws_cfg = get_aws_config()
    sqs_client = get_sqs_client()
    auth_token = get_authorization_token(event)
    if not auth_token:
        return error_response(HTTPStatus.UNAUTHORIZED, "Missing Authorization header")

    debug_auth = os.environ.get("AUTH_DEBUG", "").strip() in {"1", "true", "TRUE", "yes", "YES"}
    if debug_auth:
        # Log only safe metadata. The raw Authorization header must never be logged.
        from ..domain.auth import hash_token

        token_hash = hash_token(auth_token)
        logger.info(
            "[upload] auth debug: token_len=%s token_hash_prefix=%s token_hash_suffix=%s",
            len(auth_token),
            token_hash[:12],
            token_hash[-8:],
        )

    try:
        body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    idempotency_key = get_header(event, "idempotency-key")
    if not idempotency_key:
        return error_response(HTTPStatus.BAD_REQUEST, "Idempotency-Key header required")

    now = datetime.now(timezone.utc)

    schema_version = body.get("schema_version")
    upload_id = body.get("upload_id")
    device_id = body.get("device_id")

    if schema_version is None or upload_id is None or device_id is None:
        return error_response(
            HTTPStatus.BAD_REQUEST,
            "schema_version, upload_id, and device_id are required",
        )

    # Validate device token and resolve tenant/partner.
    with get_connection() as conn, conn.cursor() as cur:
        try:
            token_record = resolve_device_token(cur, auth_token, expected_device_id=device_id)
        except AuthError as exc:
            logger.info("[upload] Device token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)
        tenant_id = token_record.tenant_id
        partner_id = token_record.partner_id

        # Idempotency check
        body_hash = _hash_body(body)
        cur.execute(
            """
            SELECT body_hash, status
            FROM usage_idempotency
            WHERE device_id = %s AND idempotency_key = %s
            """,
            (device_id, idempotency_key),
        )
        existing = cur.fetchone()
        if existing:
            existing_hash, _existing_status = existing
            if existing_hash != body_hash:
                return error_response(HTTPStatus.CONFLICT, "Idempotency conflict")
            # Same body; treat as successful replay regardless of status.
            resp = UploadResponse(ok=True, received_at_utc=now)
            return json_response(HTTPStatus.ACCEPTED, resp)

        # Create idempotency record as in_progress
        cur.execute(
            """
            INSERT INTO usage_idempotency (
                device_id, idempotency_key, body_hash,
                status, first_seen_at_utc, last_updated_at_utc
            )
            VALUES (%s, %s, %s,
                    'in_progress', %s, %s)
            """,
            (device_id, idempotency_key, body_hash, now, now),
        )
        conn.commit()

    # Enqueue to SQS for async S3 write.
    message: dict[str, Any] = {
        "tenant_id": tenant_id,
        "partner_id": partner_id,
        "device_id": device_id,
        "upload_id": upload_id,
        "schema_version": schema_version,
        "idempotency_key": idempotency_key,
        "payload": body,
    }
    message_body = json.dumps(message, default=str)

    try:
        sqs_client.send_message(
            QueueUrl=aws_cfg.usage_queue_url,
            MessageBody=message_body,
        )
    except ClientError:
        # In local development with a custom SQS endpoint (e.g. LocalStack),
        # SQS may intermittently fail. Fall back to inline processing instead
        # of failing the request so agents can continue to upload.
        logger.warning("[upload] Error sending SQS message", exc_info=True)
        if aws_cfg.sqs_endpoint_url:
            sqs_event = {"Records": [{"body": message_body}]}
            upload_to_s3.handler(sqs_event, None)
        else:
            return error_response(
                HTTPStatus.INTERNAL_SERVER_ERROR,
                "Failed to enqueue upload",
            )

    resp = UploadResponse(ok=True, received_at_utc=now)
    return json_response(HTTPStatus.ACCEPTED, resp)