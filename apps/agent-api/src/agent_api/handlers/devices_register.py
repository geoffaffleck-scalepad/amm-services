import logging
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any, Dict

from ..db import get_connection
from ..domain.auth import AuthError, hash_token, resolve_enrollment_token
from ..logging_config import configure_logging
from ..utils import error_response, get_authorization_token, json_response, parse_json_body

configure_logging()
logger = logging.getLogger(__name__)


@dataclass
class DeviceRegisterResponse:
    device_id: str
    device_token: str
    token_expires_at_utc: datetime | None


def handler(event: Dict[str, Any], _context: Any) -> Dict[str, Any]:
    """POST /v1/devices/register

    Authorization: Bearer <enrollment_token>
    """
    auth_token = get_authorization_token(event)
    if not auth_token:
        return error_response(HTTPStatus.UNAUTHORIZED, "Missing Authorization header")

    try:
        body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    # The agent may provide a stable, OS-derived identifier for the machine/user context.
    # We store that as an external identifier (client_device_id) and issue our own internal
    # device id (devices.id) so we can support merges and re-enrollment flows later.
    client_device_id = body.get("device_id")
    agent_version = body.get("agent_version")
    os_name = body.get("os")
    os_version = body.get("os_version")
    installed_at_utc = body.get("installed_at_utc")

    if not agent_version or not os_name:
        return error_response(HTTPStatus.BAD_REQUEST, "agent_version and os are required")

    now = datetime.now(timezone.utc)

    # Look up enrollment token
    with get_connection() as conn, conn.cursor() as cur:
        try:
            enrollment = resolve_enrollment_token(cur, auth_token, now=now)
        except AuthError as exc:
            logger.info("[devices_register] Enrollment token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)

        client_device_id_norm: str | None = None
        if isinstance(client_device_id, str):
            client_device_id_norm = client_device_id.strip() or None
        elif client_device_id is not None:
            # If the client sends a non-string (shouldn't happen), coerce to string.
            client_device_id_norm = str(client_device_id).strip() or None

        # Upsert device:
        # - If we have a client_device_id, reuse the existing device row for this tenant if present.
        # - Otherwise (or if not found), create a new internal device id.
        device_id = "d_" + secrets.token_hex(12)
        if client_device_id_norm:
            cur.execute(
                """
                SELECT id
                FROM devices
                WHERE tenant_id = %s AND client_device_id = %s
                ORDER BY created_at_utc ASC, id ASC
                LIMIT 1
                """,
                (enrollment.tenant_id, client_device_id_norm),
            )
            existing = cur.fetchone()
            if existing:
                device_id = existing[0]

        cur.execute(
            """
            INSERT INTO devices (
                id, tenant_id, partner_id, site_id,
                client_device_id,
                os, os_version,
                agent_version,
                installed_at_utc,
                last_seen_at_utc,
                status
            )
            VALUES (%s, %s, %s, %s,
                    %s,
                    %s, %s,
                    %s,
                    %s,
                    %s,
                    'active')
            ON CONFLICT (id) DO UPDATE
            SET client_device_id = COALESCE(EXCLUDED.client_device_id, devices.client_device_id),
                agent_version = EXCLUDED.agent_version,
                os = EXCLUDED.os,
                os_version = EXCLUDED.os_version,
                last_seen_at_utc = EXCLUDED.last_seen_at_utc
            """,
            (
                device_id,
                enrollment.tenant_id,
                enrollment.partner_id,
                enrollment.site_id,
                client_device_id_norm,
                os_name,
                os_version,
                agent_version,
                installed_at_utc or now,
                now,
            ),
        )

        # Issue device token
        device_token = "devtok_" + secrets.token_urlsafe(32)
        device_token_hash = hash_token(device_token)

        cur.execute(
            """
            INSERT INTO device_tokens (
                id, device_id, tenant_id, partner_id,
                token_hash, issued_at_utc, status
            )
            VALUES (%s, %s, %s, %s,
                    %s, %s, 'active')
            """,
            (
                "dt_" + secrets.token_hex(8),
                device_id,
                enrollment.tenant_id,
                enrollment.partner_id,
                device_token_hash,
                now,
            ),
        )

        # Decrement enrollment token remaining_uses if limited.
        if enrollment.remaining_uses is not None:
            cur.execute(
                """
                UPDATE enrollment_tokens
                SET remaining_uses = remaining_uses - 1,
                    status = CASE
                        WHEN remaining_uses - 1 <= 0 THEN 'exhausted'
                        ELSE status
                    END
                WHERE id = %s
                """,
                (enrollment.enrollment_id,),
            )

        conn.commit()

    resp = DeviceRegisterResponse(
        device_id=device_id,
        device_token=device_token,
        token_expires_at_utc=None,
    )
    return json_response(HTTPStatus.CREATED, resp)
