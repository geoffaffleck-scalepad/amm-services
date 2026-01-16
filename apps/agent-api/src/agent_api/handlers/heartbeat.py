import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any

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

    Receives heartbeat signals from agent devices and stores them in the database.
    Also updates the device's last_seen_at_utc timestamp.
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
    agent_version = body.get("agent_version")
    generated_at_utc_str = body.get("generated_at_utc")

    if not device_id:
        return error_response(HTTPStatus.BAD_REQUEST, "device_id is required")
    if not agent_version:
        return error_response(HTTPStatus.BAD_REQUEST, "agent_version is required")
    if not generated_at_utc_str:
        return error_response(HTTPStatus.BAD_REQUEST, "generated_at_utc is required")

    # Parse the generated_at_utc timestamp (RFC3339Nano format)
    try:
        # Python's fromisoformat handles most RFC3339 formats.
        # For nanosecond precision, we truncate to microseconds since Python
        # datetime only supports microseconds.
        generated_at_utc = datetime.fromisoformat(
            generated_at_utc_str.replace("Z", "+00:00")
        )
    except ValueError:
        return error_response(
            HTTPStatus.BAD_REQUEST,
            "generated_at_utc must be a valid RFC3339 timestamp",
        )

    # Extract optional user_identity fields
    user_identity = body.get("user_identity") or {}
    user_key = user_identity.get("user_key")
    username = user_identity.get("username")
    join_type = user_identity.get("join_type")

    now = datetime.now(timezone.utc)

    with get_connection() as conn, conn.cursor() as cur:
        # Validate device token and resolve tenant/partner
        try:
            token_record = resolve_device_token(
                cur, auth_token, expected_device_id=device_id
            )
        except AuthError as exc:
            logger.info("[heartbeat] Device token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)

        tenant_id = token_record.tenant_id
        partner_id = token_record.partner_id

        # Insert heartbeat record
        cur.execute(
            """
            INSERT INTO heartbeats (
                tenant_id, partner_id, device_id, agent_version,
                user_key, username, join_type,
                generated_at_utc, received_at_utc
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                tenant_id,
                partner_id,
                device_id,
                agent_version,
                user_key,
                username,
                join_type,
                generated_at_utc,
                now,
            ),
        )

        # Update device's last_seen_at_utc and agent_version
        cur.execute(
            """
            UPDATE devices
            SET last_seen_at_utc = %s,
                agent_version = %s
            WHERE id = %s
            """,
            (now, agent_version, device_id),
        )

        conn.commit()

    logger.info(
        "[heartbeat] Recorded heartbeat for device=%s tenant=%s",
        device_id,
        tenant_id,
    )

    resp = HeartbeatResponse(ok=True, received_at_utc=now)
    return json_response(HTTPStatus.OK, resp)
