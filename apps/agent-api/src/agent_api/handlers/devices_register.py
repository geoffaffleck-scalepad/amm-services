from __future__ import annotations

import json
import logging
import secrets
import traceback
from dataclasses import dataclass
from datetime import datetime, timezone
from http import HTTPStatus
from typing import Any, cast

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..aws_clients import get_aws_config, get_s3_client
from ..db import get_connection
from ..domain.auth import AuthError, hash_token, resolve_enrollment_token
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


class DeviceRegisterRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    agent_version: str = Field(min_length=1)
    os: str = Field(min_length=1)
    device_id: str | None = None
    os_version: str | None = None
    installed_at_utc: datetime | None = None
    # New fields for user enrollment
    user_key: str | None = None
    username: str | None = None


@dataclass(frozen=True, slots=True)
class DeviceRegisterResponse:
    device_id: str
    device_token: str
    token_expires_at_utc: datetime | None


def _upload_error_log_to_s3(
    *,
    tenant_id: str,
    partner_id: str,
    device_id: str,
    error_message: str,
    error_details: dict[str, Any],
    timestamp: datetime,
) -> str | None:
    """Upload enrollment error details to S3 for DevOps troubleshooting.

    Returns the S3 key on success, None if upload fails.
    """
    try:
        aws_cfg = get_aws_config()
        s3_client = get_s3_client()

        # Use enrollment_logs_bucket if configured, otherwise fall back to usage_bucket
        bucket = aws_cfg.enrollment_logs_bucket or aws_cfg.usage_bucket

        # S3 key format: enrollment-errors/{tenant_id}/{partner_id}/{device_id}/{timestamp}.json
        timestamp_str = timestamp.strftime("%Y%m%dT%H%M%SZ")
        s3_key = f"enrollment-errors/{tenant_id}/{partner_id}/{device_id}/{timestamp_str}.json"

        log_content = {
            "timestamp": timestamp.isoformat(),
            "tenant_id": tenant_id,
            "partner_id": partner_id,
            "device_id": device_id,
            "error_message": error_message,
            "details": error_details,
        }

        s3_client.put_object(
            Bucket=bucket,
            Key=s3_key,
            Body=json.dumps(log_content, default=str),
            ContentType="application/json",
        )

        logger.info(
            "[devices_register] Uploaded error log to S3: bucket=%s key=%s",
            bucket,
            s3_key,
        )
        return s3_key

    except Exception:
        logger.exception("[devices_register] Failed to upload error log to S3")
        return None


def _create_or_get_user(
    cur: Any,
    *,
    tenant_id: str,
    user_key: str,
    username: str | None,
    now: datetime,
) -> int:
    """Create or get a user by user_key within a tenant.

    Returns the user's id.
    """
    cur.execute(
        """
        INSERT INTO users (tenant_id, user_key, username, created_at_utc, updated_at_utc)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (tenant_id, user_key)
        DO UPDATE SET
            username = COALESCE(EXCLUDED.username, users.username),
            updated_at_utc = EXCLUDED.updated_at_utc
        RETURNING id
        """,
        (tenant_id, user_key, username, now, now),
    )
    row = cur.fetchone()
    return cast(int, row[0])


def _create_device_user_link(
    cur: Any,
    *,
    device_id: str,
    user_id: int,
    tenant_id: str,
    is_enrolling_user: bool,
    now: datetime,
) -> None:
    """Create or update a device-user relationship."""
    cur.execute(
        """
        INSERT INTO device_users (
            device_id, user_id, tenant_id, is_enrolling_user,
            enrolled_at_utc, first_seen_at_utc, last_seen_at_utc, created_at_utc
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (device_id, user_id)
        DO UPDATE SET
            is_enrolling_user = device_users.is_enrolling_user OR EXCLUDED.is_enrolling_user,
            enrolled_at_utc = COALESCE(device_users.enrolled_at_utc, EXCLUDED.enrolled_at_utc),
            last_seen_at_utc = EXCLUDED.last_seen_at_utc
        """,
        (
            device_id,
            user_id,
            tenant_id,
            is_enrolling_user,
            now if is_enrolling_user else None,
            now,
            now,
            now,
        ),
    )


def _create_device_enrollment_record(
    cur: Any,
    *,
    device_id: str,
    enrollment_token_id: str,
    tenant_id: str,
    partner_id: str,
    user_id: int | None,
    status: str,
    error_message: str | None,
    s3_error_log_key: str | None,
    now: datetime,
) -> str:
    """Create a device enrollment record to track the enrollment attempt.

    Returns the enrollment record id.
    """
    enrollment_id = "de_" + secrets.token_hex(12)
    cur.execute(
        """
        INSERT INTO device_enrollments (
            id, device_id, enrollment_token_id, tenant_id, partner_id,
            user_id, status, error_message, s3_error_log_key, created_at_utc
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            enrollment_id,
            device_id,
            enrollment_token_id,
            tenant_id,
            partner_id,
            user_id,
            status,
            error_message,
            s3_error_log_key,
            now,
        ),
    )
    return enrollment_id


def _handle_enrollment_error(
    *,
    cur: Any,
    enrollment: Any,
    req: DeviceRegisterRequest,
    error_message: str,
    error_details: dict[str, Any],
    now: datetime,
) -> LambdaResponse:
    """Handle enrollment failure by creating error device and logging to S3."""
    # Generate a device ID for the error record
    device_id = "d_" + secrets.token_hex(12)

    # If we have a client device_id, check if there's an existing device
    if req.device_id:
        cur.execute(
            """
            SELECT id, status
            FROM devices
            WHERE tenant_id = %s AND client_device_id = %s
            ORDER BY created_at_utc ASC, id ASC
            LIMIT 1
            """,
            (enrollment.tenant_id, req.device_id),
        )
        existing = cur.fetchone()
        if existing:
            device_id = cast(str, existing[0])

    installed_at = req.installed_at_utc or now

    # Create or update device with 'error' status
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
                'error')
        ON CONFLICT (id) DO UPDATE
        SET client_device_id = COALESCE(EXCLUDED.client_device_id, devices.client_device_id),
            agent_version = EXCLUDED.agent_version,
            os = EXCLUDED.os,
            os_version = EXCLUDED.os_version,
            last_seen_at_utc = EXCLUDED.last_seen_at_utc,
            status = 'error'
        """,
        (
            device_id,
            enrollment.tenant_id,
            enrollment.partner_id,
            enrollment.site_id,
            req.device_id,
            req.os,
            req.os_version,
            req.agent_version,
            installed_at,
            now,
        ),
    )

    # Upload error details to S3
    s3_key = _upload_error_log_to_s3(
        tenant_id=enrollment.tenant_id,
        partner_id=enrollment.partner_id,
        device_id=device_id,
        error_message=error_message,
        error_details=error_details,
        timestamp=now,
    )

    # Create device enrollment record with error status
    _create_device_enrollment_record(
        cur,
        device_id=device_id,
        enrollment_token_id=enrollment.enrollment_id,
        tenant_id=enrollment.tenant_id,
        partner_id=enrollment.partner_id,
        user_id=None,
        status="error",
        error_message=error_message,
        s3_error_log_key=s3_key,
        now=now,
    )

    return error_response(
        HTTPStatus.INTERNAL_SERVER_ERROR,
        f"Enrollment failed: {error_message}",
    )


def handler(event: LambdaEvent, _context: Any) -> LambdaResponse:
    """POST /v1/devices/register

    Authorization: Bearer <enrollment_token>

    Creates a device and optionally a user on successful enrollment.
    Tracks enrollment attempts in device_enrollments table.
    On error, creates device with 'error' status and logs to S3.
    """
    auth_token = get_authorization_token(event)
    if not auth_token:
        return error_response(HTTPStatus.UNAUTHORIZED, "Missing Authorization header")

    try:
        raw_body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    try:
        req = DeviceRegisterRequest.model_validate(raw_body)
    except ValidationError as e:
        # Return the first error detail for simplicity
        return error_response(HTTPStatus.BAD_REQUEST, e.errors()[0]["msg"])

    now = datetime.now(timezone.utc)

    # Look up enrollment token
    with get_connection() as conn, conn.cursor() as cur:
        try:
            enrollment = resolve_enrollment_token(cur, auth_token, now=now)
        except AuthError as exc:
            logger.info("[devices_register] Enrollment token rejected: %s", exc.message)
            return error_response(exc.status, exc.message)

        try:
            # Upsert device:
            # - If we have a device_id (client_device_id), reuse the existing device row for this tenant if present.
            # - Otherwise (or if not found), create a new internal device id.
            device_id = "d_" + secrets.token_hex(12)
            existing_status: str | None = None

            if req.device_id:
                cur.execute(
                    """
                    SELECT id, status
                    FROM devices
                    WHERE tenant_id = %s AND client_device_id = %s
                    ORDER BY created_at_utc ASC, id ASC
                    LIMIT 1
                    """,
                    (enrollment.tenant_id, req.device_id),
                )
                existing = cur.fetchone()
                if existing:
                    device_id = cast(str, existing[0])
                    existing_status = cast(str, existing[1])

            installed_at = req.installed_at_utc or now

            # Create or update device - always set status to 'active' on successful enrollment
            # This handles the case where a device previously had 'error' status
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
                    last_seen_at_utc = EXCLUDED.last_seen_at_utc,
                    status = 'active'
                """,
                (
                    device_id,
                    enrollment.tenant_id,
                    enrollment.partner_id,
                    enrollment.site_id,
                    req.device_id,
                    req.os,
                    req.os_version,
                    req.agent_version,
                    installed_at,
                    now,
                ),
            )

            # Log status transition from error to active
            if existing_status == "error":
                logger.info(
                    "[devices_register] Device status transitioned from 'error' to 'active': device_id=%s",
                    device_id,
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

            # Create user and user-device relationship if user_key is provided
            user_id: int | None = None
            if req.user_key:
                user_id = _create_or_get_user(
                    cur,
                    tenant_id=enrollment.tenant_id,
                    user_key=req.user_key,
                    username=req.username,
                    now=now,
                )

                _create_device_user_link(
                    cur,
                    device_id=device_id,
                    user_id=user_id,
                    tenant_id=enrollment.tenant_id,
                    is_enrolling_user=True,
                    now=now,
                )

                logger.info(
                    "[devices_register] Created user and device-user link: user_id=%s device_id=%s",
                    user_id,
                    device_id,
                )

            # Create device enrollment record for successful enrollment
            _create_device_enrollment_record(
                cur,
                device_id=device_id,
                enrollment_token_id=enrollment.enrollment_id,
                tenant_id=enrollment.tenant_id,
                partner_id=enrollment.partner_id,
                user_id=user_id,
                status="success",
                error_message=None,
                s3_error_log_key=None,
                now=now,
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

        except Exception as exc:
            conn.rollback()
            logger.exception("[devices_register] Enrollment failed with error")

            # Handle enrollment error - create error device and log to S3
            error_message = str(exc)
            error_details = {
                "exception_type": type(exc).__name__,
                "traceback": traceback.format_exc(),
                "request": {
                    "agent_version": req.agent_version,
                    "os": req.os,
                    "os_version": req.os_version,
                    "device_id": req.device_id,
                    "user_key": req.user_key,
                    "username": req.username,
                },
            }

            # Create a new transaction for error handling
            try:
                return _handle_enrollment_error(
                    cur=cur,
                    enrollment=enrollment,
                    req=req,
                    error_message=error_message,
                    error_details=error_details,
                    now=now,
                )
            except Exception:
                logger.exception("[devices_register] Failed to create error record")
                return error_response(
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    f"Enrollment failed: {error_message}",
                )
            finally:
                conn.commit()

    resp = DeviceRegisterResponse(
        device_id=device_id,
        device_token=device_token,
        token_expires_at_utc=None,
    )
    return json_response(HTTPStatus.CREATED, resp)
