import logging
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from typing import Any, Dict, List

import psycopg2

from ..db import get_connection
from ..domain.auth import AuthError, hash_token
from ..logging_config import configure_logging
from ..utils import (
    error_response,
    get_authorization_token,
    get_query_param,
    get_request_method,
    get_request_path,
    json_response,
    parse_json_body,
)

configure_logging()
logger = logging.getLogger(__name__)


@dataclass
class EnrollmentTokenResponse:
    enrollment_token: str
    token_id: str
    token_preview: str
    expires_at_utc: datetime
    remaining_uses: int | None


def _generate_enrollment_token() -> tuple[str, str]:
    raw = "enroll_" + secrets.token_urlsafe(32)
    token_id = "et_" + secrets.token_hex(8)
    return token_id, raw


def _token_preview(token: str) -> str:
    # Non-secret preview to help humans identify tokens in UIs/logs.
    # Store only a short suffix; the full token is never retrievable.
    suffix_len = 8
    if len(token) <= suffix_len:
        return token
    return token[-suffix_len:]


def _format_token_preview(preview: str | None) -> str | None:
    if not preview:
        return None
    # Make it obvious this is truncated (human UX only; not a security boundary).
    if preview.startswith("..."):
        return preview
    return f"...{preview}"


def _get_claims(event: Dict[str, Any]) -> Dict[str, Any]:
    # HTTP API JWT authorizer places claims under requestContext.authorizer.jwt.claims.
    # REST API / Cognito authorizers typically place claims under requestContext.authorizer.claims.
    rc = event.get("requestContext") or {}
    if isinstance(rc, dict):
        authorizer = rc.get("authorizer") or {}
        if isinstance(authorizer, dict):
            claims = authorizer.get("claims")
            if isinstance(claims, dict):
                return claims
            if isinstance(claims, str) and claims.strip():
                # Some authorizers may serialize claims as a JSON string.
                import json

                try:
                    parsed = json.loads(claims)
                except ValueError:
                    parsed = None
                if isinstance(parsed, dict):
                    return parsed
            jwt_ctx = authorizer.get("jwt") or {}
            if isinstance(jwt_ctx, dict):
                claims = jwt_ctx.get("claims")
                if isinstance(claims, dict):
                    return claims
                if isinstance(claims, str) and claims.strip():
                    import json

                    try:
                        parsed = json.loads(claims)
                    except ValueError:
                        parsed = None
                    if isinstance(parsed, dict):
                        return parsed
    return {}


def _extract_cognito_sub(claims: Dict[str, Any]) -> str | None:
    sub = claims.get("sub")
    if isinstance(sub, str) and sub:
        return sub
    return None


def _user_can_manage_tenant(
    cur: Any,
    *,
    cognito_sub: str,
    tenant_id: str,
    tenant_partner_id: str,
) -> bool:
    """DB-backed authorization for enrollment token management.

    We intentionally do *not* rely on Cognito groups/roles/custom claims for authorization,
    because the DB is the source of truth for which Cognito users can manage which
    partners/tenants.

    Since schemas can vary slightly across environments, we try a small set of common
    column patterns and fail closed if nothing matches.
    """
    # In our DB, the Cognito subject is typically stored as `sub`.
    # Keep fallbacks to tolerate older schemas.
    sub_columns = ("sub", "cognito_sub", "cognito_user_sub", "cognito_subject", "user_sub")
    partner_columns = ("partner_id", "partner", "partner_slug")
    tenant_columns = ("tenant_id", "tenant", "tenant_slug")
    status_columns = ("status",)

    # 1) Platform-wide admin.
    #
    # Policy: platform_admin can manage enrollment tokens for *any* partner/tenant.
    # In some deployments, platform_admin rows have a blank partner_id (NULL/empty).
    # We therefore do not require partner/tenant columns for this check.
    for sub_col in sub_columns:
        try:
            cur.execute(
                f"""
                SELECT 1
                FROM partner_users
                WHERE {sub_col} = %s
                  AND lower(role) = 'platform_admin'
                LIMIT 1
                """,
                (cognito_sub,),
            )
            if cur.fetchone():
                return True
        except psycopg2.Error:
            pass

    # 2) Tenant-scoped membership.
    for sub_col in sub_columns:
        for tenant_col in tenant_columns:
            for status_col in status_columns:
                try:
                    cur.execute(
                        f"""
                        SELECT 1
                        FROM partner_users
                        WHERE {sub_col} = %s
                          AND {tenant_col} = %s
                          AND {status_col} = 'active'
                        LIMIT 1
                        """,
                        (cognito_sub, tenant_id),
                    )
                    if cur.fetchone():
                        return True
                except psycopg2.Error:
                    pass
            # Same query without status constraint (for schemas without status).
            try:
                cur.execute(
                    f"""
                    SELECT 1
                    FROM partner_users
                    WHERE {sub_col} = %s
                      AND {tenant_col} = %s
                    LIMIT 1
                    """,
                    (cognito_sub, tenant_id),
                )
                if cur.fetchone():
                    return True
            except psycopg2.Error:
                pass

    # 3) Partner-scoped membership (most common).
    for sub_col in sub_columns:
        for partner_col in partner_columns:
            for status_col in status_columns:
                try:
                    cur.execute(
                        f"""
                        SELECT 1
                        FROM partner_users
                        WHERE {sub_col} = %s
                          AND {partner_col} = %s
                          AND {status_col} = 'active'
                        LIMIT 1
                        """,
                        (cognito_sub, tenant_partner_id),
                    )
                    if cur.fetchone():
                        return True
                except psycopg2.Error:
                    pass

            try:
                cur.execute(
                    f"""
                    SELECT 1
                    FROM partner_users
                    WHERE {sub_col} = %s
                      AND {partner_col} = %s
                    LIMIT 1
                    """,
                    (cognito_sub, tenant_partner_id),
                )
                if cur.fetchone():
                    return True
            except psycopg2.Error:
                pass

    logger.info(
        "[enrollment_tokens] partner_users did not authorize cognito_sub=%s for tenant_id=%s partner_id=%s",
        cognito_sub,
        tenant_id,
        tenant_partner_id,
    )
    return False


def _authorize_partner_tenant(
    cur: Any,
    *,
    event: Dict[str, Any],
    tenant_id: str,
) -> str:
    """Authorize the caller for a tenant and return the tenant's partner_id.

    Requires an API Gateway JWT authorizer to have validated the token and populated claims.
    """
    auth_token = get_authorization_token(event)
    if not auth_token:
        raise PermissionError("Missing Authorization header")

    claims = _get_claims(event)
    if not claims:
        # This should never happen when the API Gateway route is configured with a JWT authorizer.
        # Log only structure (no token/claims) to help diagnose miswired routes/stages.
        rc = event.get("requestContext")
        authorizer = None
        if isinstance(rc, dict):
            authorizer = rc.get("authorizer")
        authorizer_keys: list[str] | None = None
        jwt_keys: list[str] | None = None
        if isinstance(authorizer, dict):
            authorizer_keys = sorted(str(k) for k in authorizer.keys())
            jwt_ctx = authorizer.get("jwt")
            if isinstance(jwt_ctx, dict):
                jwt_keys = sorted(str(k) for k in jwt_ctx.keys())
        logger.warning(
            "[enrollment_tokens] Missing JWT claims from API Gateway authorizer; "
            "requestContext.authorizer keys=%s jwt_keys=%s",
            authorizer_keys,
            jwt_keys,
        )
        raise PermissionError("Missing JWT claims (authorizer not configured)")

    cognito_sub = _extract_cognito_sub(claims)
    if not cognito_sub:
        raise AuthError(HTTPStatus.FORBIDDEN, "Missing sub claim")

    cur.execute(
        """
        SELECT partner_id, status
        FROM tenants
        WHERE id = %s
        """,
        (tenant_id,),
    )
    row = cur.fetchone()
    if not row:
        raise AuthError(HTTPStatus.NOT_FOUND, "Tenant not found")
    tenant_partner_id, tenant_status = row
    if tenant_status != "active":
        raise AuthError(HTTPStatus.FORBIDDEN, "Tenant not active")

    if not _user_can_manage_tenant(
        cur,
        cognito_sub=cognito_sub,
        tenant_id=tenant_id,
        tenant_partner_id=tenant_partner_id,
    ):
        # Hide existence of tenant_ids outside scope.
        raise AuthError(HTTPStatus.NOT_FOUND, "Tenant not found")

    return tenant_partner_id


@dataclass
class EnrollmentTokenMetadata:
    token_id: str
    tenant_id: str
    partner_id: str
    site_id: str | None
    description: str
    token_preview: str | None
    max_uses: int | None
    remaining_uses: int | None
    expires_at_utc: datetime | None
    status: str
    created_at_utc: datetime | None


def _row_to_metadata(row: Any, *, now: datetime) -> EnrollmentTokenMetadata:
    (
        token_id,
        tenant_id,
        partner_id,
        site_id,
        description,
        token_preview,
        max_uses,
        remaining_uses,
        expires_at_utc,
        status,
        created_at_utc,
    ) = row

    is_expired = bool(expires_at_utc is not None and expires_at_utc <= now)
    # Enrollment token previews are only meant to help humans identify tokens in UIs.
    # If the token is expired, omit the preview entirely so callers can't accidentally
    # propagate / display token identifiers for unusable credentials.
    effective_preview = None if is_expired else _format_token_preview(token_preview)

    return EnrollmentTokenMetadata(
        token_id=token_id,
        tenant_id=tenant_id,
        partner_id=partner_id,
        site_id=site_id,
        description=description or "",
        token_preview=effective_preview,
        max_uses=max_uses,
        remaining_uses=remaining_uses,
        expires_at_utc=expires_at_utc,
        status=status,
        created_at_utc=created_at_utc,
    )


def _handle_create(event: Dict[str, Any]) -> Dict[str, Any]:
    """POST /v1/enrollment-tokens

    Body includes tenant_id and token settings. partner_id is derived from the tenant record.

    This handler expects API Gateway to enforce JWT authentication (Cognito authorizer),
    and this function enforces role + tenant ownership via DB checks.
    """
    try:
        body = parse_json_body(event)
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")

    tenant_id = body.get("tenant_id")
    site_id = body.get("site_id")
    expires_in_seconds = body.get("expires_in_seconds", 7 * 24 * 3600)
    max_uses = body.get("max_uses")
    description = body.get("description", "")

    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(seconds=int(expires_in_seconds))

    token_id, enrollment_token = _generate_enrollment_token()
    token_hash = hash_token(enrollment_token)
    token_preview = _token_preview(enrollment_token)

    with get_connection() as conn, conn.cursor() as cur:
        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)

        try:
            cur.execute(
                """
                INSERT INTO enrollment_tokens (
                    id, tenant_id, partner_id, site_id,
                    token_preview,
                    token_hash, description,
                    max_uses, remaining_uses,
                    expires_at_utc, status,
                    created_at_utc
                )
                VALUES (%s, %s, %s, %s,
                        %s,
                        %s, %s,
                        %s, %s,
                        %s, 'active',
                        %s)
                """,
                (
                    token_id,
                    tenant_id,
                    partner_id,
                    site_id,
                    token_preview,
                    token_hash,
                    description,
                    max_uses,
                    max_uses,
                    expires_at,
                    now,
                ),
            )
        except psycopg2.Error as exc:
            conn.rollback()
            # 23503 is the SQLSTATE for foreign key violation in Postgres.
            if getattr(exc, "pgcode", None) == "23503":
                return error_response(
                    HTTPStatus.BAD_REQUEST,
                    "Unknown partner_id or tenant_id (foreign key violation)",
                )
            # Log the error to help debugging; in Lambda this appears in CloudWatch,
            # locally in the container logs.
            logger.exception("[enrollment_tokens] Database error")
            return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, "Database error creating token")
        else:
            conn.commit()

    resp = EnrollmentTokenResponse(
        enrollment_token=enrollment_token,
        token_id=token_id,
        token_preview=_format_token_preview(token_preview) or "",
        expires_at_utc=expires_at,
        remaining_uses=max_uses,
    )
    return json_response(HTTPStatus.OK, resp)


def _handle_list(event: Dict[str, Any]) -> Dict[str, Any]:
    """GET /v1/enrollment-tokens?tenant_id=..."""
    tenant_id = get_query_param(event, "tenant_id")
    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    limit_raw = get_query_param(event, "limit") or "50"
    offset_raw = get_query_param(event, "offset") or "0"
    try:
        limit = max(1, min(200, int(limit_raw)))
        offset = max(0, int(offset_raw))
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid limit/offset")

    with get_connection() as conn, conn.cursor() as cur:
        now = datetime.now(timezone.utc)
        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)

        cur.execute(
            """
            SELECT
                id, tenant_id, partner_id, site_id,
                description, token_preview, max_uses, remaining_uses,
                expires_at_utc, status, created_at_utc
            FROM enrollment_tokens
            WHERE tenant_id = %s AND partner_id = %s
              AND (expires_at_utc IS NULL OR expires_at_utc > %s)
            ORDER BY created_at_utc DESC, id DESC
            LIMIT %s OFFSET %s
            """,
            (tenant_id, partner_id, now, limit, offset),
        )
        rows = cur.fetchall()
        items: List[Dict[str, Any]] = [_row_to_metadata(r, now=now).__dict__ for r in rows]

        # Determine has_more via one extra row count query (cheap enough at this scale).
        cur.execute(
            """
            SELECT COUNT(1)
            FROM enrollment_tokens
            WHERE tenant_id = %s AND partner_id = %s
              AND (expires_at_utc IS NULL OR expires_at_utc > %s)
            """,
            (tenant_id, partner_id, now),
        )
        total = int(cur.fetchone()[0])

    return json_response(
        HTTPStatus.OK,
        {
            "items": items,
            "limit": limit,
            "offset": offset,
            "has_more": (offset + limit) < total,
        },
    )


def _handle_get(event: Dict[str, Any], token_id: str) -> Dict[str, Any]:
    """GET /v1/enrollment-tokens/{token_id}?tenant_id=..."""
    tenant_id = get_query_param(event, "tenant_id")
    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    with get_connection() as conn, conn.cursor() as cur:
        now = datetime.now(timezone.utc)
        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)

        cur.execute(
            """
            SELECT
                id, tenant_id, partner_id, site_id,
                description, token_preview, max_uses, remaining_uses,
                expires_at_utc, status, created_at_utc
            FROM enrollment_tokens
            WHERE id = %s AND tenant_id = %s AND partner_id = %s
            """,
            (token_id, tenant_id, partner_id),
        )
        row = cur.fetchone()
        if not row:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")
        item = _row_to_metadata(row, now=now).__dict__

    return json_response(HTTPStatus.OK, item)


def _handle_revoke(event: Dict[str, Any], token_id: str) -> Dict[str, Any]:
    """POST /v1/enrollment-tokens/{token_id}/revoke"""
    tenant_id = get_query_param(event, "tenant_id")
    if not tenant_id:
        try:
            body = parse_json_body(event)
        except ValueError:
            return error_response(HTTPStatus.BAD_REQUEST, "Invalid JSON body")
        tenant_id = body.get("tenant_id")

    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    with get_connection() as conn, conn.cursor() as cur:
        now = datetime.now(timezone.utc)
        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)

        cur.execute(
            """
            UPDATE enrollment_tokens
            SET status = 'revoked'
            WHERE id = %s AND tenant_id = %s AND partner_id = %s
            RETURNING
                id, tenant_id, partner_id, site_id,
                description, token_preview, max_uses, remaining_uses,
                expires_at_utc, status, created_at_utc
            """,
            (token_id, tenant_id, partner_id),
        )
        row = cur.fetchone()
        if not row:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")
        conn.commit()
        item = _row_to_metadata(row, now=now).__dict__

    return json_response(HTTPStatus.OK, item)


def handler(event: Dict[str, Any], _context: Any) -> Dict[str, Any]:
    method = get_request_method(event)
    path = get_request_path(event)

    if method == "POST" and path.rstrip("/") == "/v1/enrollment-tokens":
        return _handle_create(event)

    if method == "GET" and path.rstrip("/") == "/v1/enrollment-tokens":
        return _handle_list(event)

    # /v1/enrollment-tokens/{token_id}
    if path.startswith("/v1/enrollment-tokens/"):
        parts = path.strip("/").split("/")
        # expected:
        # ["v1", "enrollment-tokens", "{token_id}"] or
        # ["v1", "enrollment-tokens", "{token_id}", "revoke"]
        if len(parts) >= 3 and parts[0] == "v1" and parts[1] == "enrollment-tokens":
            token_id = parts[2]
            if method == "GET" and len(parts) == 3:
                return _handle_get(event, token_id)
            if method == "POST" and len(parts) == 4 and parts[3] == "revoke":
                return _handle_revoke(event, token_id)

    return error_response(HTTPStatus.NOT_FOUND, "Not found")
