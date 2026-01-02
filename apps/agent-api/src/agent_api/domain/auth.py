import hashlib
import os
from dataclasses import dataclass
from datetime import datetime
from http import HTTPStatus
from typing import Any


class AuthError(Exception):
    def __init__(self, status: HTTPStatus, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class EnrollmentTokenRecord:
    enrollment_id: str
    tenant_id: str
    partner_id: str
    site_id: str | None
    max_uses: int | None
    remaining_uses: int | None
    expires_at_utc: datetime | None
    status: str


def resolve_enrollment_token(
    cur: Any,
    token: str,
    *,
    now: datetime,
) -> EnrollmentTokenRecord:
    token_hash = hash_token(token)
    cur.execute(
        """
        SELECT id, tenant_id, partner_id, site_id,
               max_uses, remaining_uses, expires_at_utc, status
        FROM enrollment_tokens
        WHERE token_hash = %s
        """,
        (token_hash,),
    )
    row = cur.fetchone()
    if not row:
        raise AuthError(HTTPStatus.FORBIDDEN, "Invalid enrollment token")

    (
        enrollment_id,
        tenant_id,
        partner_id,
        site_id,
        max_uses,
        remaining_uses,
        expires_at_utc,
        status,
    ) = row

    if status != "active":
        raise AuthError(HTTPStatus.FORBIDDEN, "Enrollment token not active")
    if expires_at_utc is not None and expires_at_utc <= now:
        raise AuthError(HTTPStatus.FORBIDDEN, "Enrollment token expired")
    if remaining_uses is not None and remaining_uses <= 0:
        raise AuthError(HTTPStatus.FORBIDDEN, "Enrollment token exhausted")

    return EnrollmentTokenRecord(
        enrollment_id=enrollment_id,
        tenant_id=tenant_id,
        partner_id=partner_id,
        site_id=site_id,
        max_uses=max_uses,
        remaining_uses=remaining_uses,
        expires_at_utc=expires_at_utc,
        status=status,
    )


@dataclass(frozen=True)
class DeviceTokenRecord:
    device_id: str
    tenant_id: str
    partner_id: str
    status: str


def resolve_device_token(
    cur: Any,
    token: str,
    *,
    expected_device_id: str,
) -> DeviceTokenRecord:
    debug_auth = os.environ.get("AUTH_DEBUG", "").strip() in {"1", "true", "TRUE", "yes", "YES"}
    token_hash = hash_token(token)
    if debug_auth:
        # Never log the raw token. Hash is safe to log and helps confirm we're
        # hashing the same value you see in the DB.
        print(
            "[auth] resolve_device_token lookup",
            {
                "token_len": len(token),
                "token_hash_prefix": token_hash[:12],
                "token_hash_suffix": token_hash[-8:],
                "expected_device_id": expected_device_id,
                "token_has_whitespace": (token.strip() != token),
            },
        )
    cur.execute(
        """
        SELECT dt.device_id, dt.tenant_id, dt.partner_id, dt.status
        FROM device_tokens dt
        WHERE dt.token_hash = %s
        """,
        (token_hash,),
    )
    row = cur.fetchone()
    if not row:
        if debug_auth:
            # Additional debug to help confirm we're on the expected DB and the
            # token is actually present.
            try:
                cur.execute(
                    "SELECT count(*) FROM device_tokens WHERE status = 'active'"
                )
                active_count = cur.fetchone()[0]
            except Exception:
                active_count = None
            print(
                "[auth] resolve_device_token not found",
                {
                    "token_hash_prefix": token_hash[:12],
                    "token_hash_suffix": token_hash[-8:],
                    "active_device_tokens": active_count,
                },
            )
        raise AuthError(HTTPStatus.UNAUTHORIZED, "Invalid device token")

    device_id, tenant_id, partner_id, status = row
    if status != "active":
        raise AuthError(HTTPStatus.FORBIDDEN, "Device token not active")
    if device_id != expected_device_id:
        raise AuthError(HTTPStatus.FORBIDDEN, "device_id in payload does not match token")

    return DeviceTokenRecord(
        device_id=device_id,
        tenant_id=tenant_id,
        partner_id=partner_id,
        status=status,
    )
