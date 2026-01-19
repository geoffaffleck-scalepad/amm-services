import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any

from ..aws_clients import get_aws_config, get_sqs_client
from ..db import get_connection
from ..domain.auth import AuthError, resolve_device_token
from ..logging_config import configure_logging
from ..utils import (
    LambdaEvent,
    LambdaResponse,
    error_response,
    get_authorization_token,
    json_response,
    parse_json_body,
)

configure_logging()
logger = logging.getLogger(__name__)


@dataclass
class HeartbeatResponse:
    ok: bool
    received_at_utc: datetime


def handler(event: LambdaEvent, _context: Any) -> LambdaResponse:
    """POST /v1/heartbeat

    Authorization: Bearer <device_token>

    Receives heartbeat signals from agent devices and enqueues them for
    async processing to update the device's last_seen_at_utc timestamp.
    """
    auth_token = get_authorization_token(event)
    if not auth_token:
        return error_response(HTTPStatus.UNAUTHORIZED, "Missing Authorization header")

    try:
        body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    # Extract required fields from the payload
    device_id = body.get("device_id")
    generated_at_utc_str = body.get("generated_at_utc")

    if not device_id:
        return error_response(HTTPStatus.BAD_REQUEST, "device_id is required")
    if not generated_at_utc_str:
        return error_response(HTTPStatus.BAD_REQUEST, "generated_at_utc is required")

    # Parse the generated_at_utc timestamp (RFC3339Nano format)
    try:
        generated_at_utc = datetime.fromisoformat(
            generated_at_utc_str.replace("Z", "+00:00")
        )
    except ValueError:
        return error_response(
            HTTPStatus.BAD_REQUEST,
            "generated_at_utc must be a valid RFC3339 timestamp",
        )

    now = datetime.now(timezone.utc)

    # Validate device token and resolve tenant/partner
    with get_connection() as conn, conn.cursor() as cur:
        try:
            token_record = resolve_device_token(
                cur, auth_token, expected_device_id=device_id
            )
        except AuthError as exc:
            logger.info("[heartbeat] Device token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)

    # Enqueue heartbeat for async processing
    aws_cfg = get_aws_config()

    if not aws_cfg.heartbeat_queue_url:
        logger.error("[heartbeat] HEARTBEAT_QUEUE_URL is not configured")
        return error_response(
            HTTPStatus.SERVICE_UNAVAILABLE,
            "Heartbeat processing is not configured",
        )

    sqs_client = get_sqs_client()
    message = {
        "device_id": device_id,
        "generated_at_utc": generated_at_utc.isoformat(),
    }

    try:
        sqs_client.send_message(
            QueueUrl=aws_cfg.heartbeat_queue_url,
            MessageBody=json.dumps(message),
        )
    except Exception:
        logger.exception("[heartbeat] Failed to enqueue heartbeat")
        return error_response(
            HTTPStatus.SERVICE_UNAVAILABLE,
            "Failed to process heartbeat",
        )

    logger.info("[heartbeat] Enqueued heartbeat for device=%s", device_id)

    resp = HeartbeatResponse(ok=True, received_at_utc=now)
    return json_response(HTTPStatus.OK, resp)
