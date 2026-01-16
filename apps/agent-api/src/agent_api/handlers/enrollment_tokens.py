import json
import logging
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from typing import Any

import psycopg2

from ..db import get_connection
from ..domain.auth import AuthError, hash_token
from ..logging_config import configure_logging
from ..utils import (
    LambdaEvent,
    LambdaResponse,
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
    expires_at_utc: datetime | None
    remaining_uses: int | None


def _cleanup_expired_cursors(cur) -> None:
    try:
        cur.execute(
            "DELETE FROM pagination_cursors WHERE expires_at_utc < %s",
            (datetime.now(timezone.utc),),
        )
    except Exception:
        # Best-effort cleanup; never fail the request.
        return


def _create_cursor(cur, *, tenant_id: str, partner_id: str, created_at_utc: datetime, token_id: str) -> str:
    token = "cur_" + secrets.token_urlsafe(24)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    payload = {
        "tenant_id": tenant_id,
        "partner_id": partner_id,
        "created_at_utc": created_at_utc.isoformat(),
        "token_id": token_id,
    }
    cur.execute(
        """
        INSERT INTO pagination_cursors (token, payload, expires_at_utc)
        VALUES (%s, %s::jsonb, %s)
        """,
        (token, json.dumps(payload), expires_at),
    )
    return token


def _load_cursor(cur, token: str) -> dict:
    cur.execute(
        """
        SELECT payload, expires_at_utc
        FROM pagination_cursors
        WHERE token = %s
        """,
        (token,),
    )
    row = cur.fetchone()
    if not row:
        raise ValueError("Cursor not found")
    payload, expires_at = row
    if isinstance(expires_at, datetime) and expires_at <= datetime.now(timezone.utc):
        raise ValueError("Cursor expired")
    if isinstance(payload, str):
        payload = json.loads(payload)
    if not isinstance(payload, dict):
        raise ValueError("Invalid cursor payload")
    return payload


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


def _get_claims(event: LambdaEvent) -> dict[str, Any]:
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


def _extract_cognito_sub(claims: dict[str, Any]) -> str | None:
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
    event: LambdaEvent,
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


def _handle_create(event: LambdaEvent) -> LambdaResponse:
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
    # Defaults:
    # - If omitted/null: tokens default to a long-lived expiry (1 year) rather than 7 days.
    # - If explicitly set to 0 or a negative value: treat as "never expires" (expires_at_utc NULL).
    expires_in_seconds_raw = body.get("expires_in_seconds")
    max_uses = body.get("max_uses")
    description = body.get("description", "")

    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    if not site_id:
        return error_response(HTTPStatus.BAD_REQUEST, "site_id is required")

    now = datetime.now(timezone.utc)
    if expires_in_seconds_raw is None:
        expires_in_seconds = 365 * 24 * 3600
    else:
        try:
            expires_in_seconds = int(expires_in_seconds_raw)
        except (TypeError, ValueError):
            return error_response(HTTPStatus.BAD_REQUEST, "Invalid expires_in_seconds")

    expires_at: datetime | None
    if expires_in_seconds <= 0:
        expires_at = None
    else:
        expires_at = now + timedelta(seconds=expires_in_seconds)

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
    return json_response(HTTPStatus.CREATED, resp)


def _handle_list(event: LambdaEvent) -> LambdaResponse:
    """GET /v1/enrollment-tokens?tenant_id=...&page_size=...&cursor=..."""
    tenant_id = get_query_param(event, "tenant_id")
    if not tenant_id:
        return error_response(HTTPStatus.BAD_REQUEST, "tenant_id is required")

    page_size_raw = get_query_param(event, "page_size") or get_query_param(event, "limit") or "50"
    try:
        page_size = max(1, min(200, int(page_size_raw)))
    except ValueError:
        return error_response(HTTPStatus.BAD_REQUEST, "Invalid page_size")

    with get_connection() as conn, conn.cursor() as cur:
        now = datetime.now(timezone.utc)
        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)

        _cleanup_expired_cursors(cur)

        cursor_token = get_query_param(event, "cursor")
        cursor_created_at: datetime | None = None
        cursor_token_id: str | None = None
        if cursor_token:
            try:
                payload = _load_cursor(cur, cursor_token)
            except ValueError:
                return error_response(HTTPStatus.BAD_REQUEST, "Invalid cursor")

            if payload.get("tenant_id") != tenant_id or payload.get("partner_id") != partner_id:
                return error_response(HTTPStatus.BAD_REQUEST, "Invalid cursor")

            created_raw = payload.get("created_at_utc")
            token_id_raw = payload.get("token_id")
            if not isinstance(created_raw, str) or not isinstance(token_id_raw, str):
                return error_response(HTTPStatus.BAD_REQUEST, "Invalid cursor")
            try:
                cursor_created_at = datetime.fromisoformat(created_raw.replace("Z", "+00:00"))
            except ValueError:
                return error_response(HTTPStatus.BAD_REQUEST, "Invalid cursor")
            cursor_token_id = token_id_raw

        where: list[str] = [
            "tenant_id = %s",
            "partner_id = %s",
            "(expires_at_utc IS NULL OR expires_at_utc > %s)",
        ]
        params: list[Any] = [tenant_id, partner_id, now]
        if cursor_created_at and cursor_token_id:
            # Descending ORDER BY requires "older than" cursor.
            where.append("(created_at_utc, id) < (%s, %s)")
            params.extend([cursor_created_at, cursor_token_id])

        cur.execute(
            f"""
            SELECT
                id, tenant_id, partner_id, site_id,
                description, token_preview, max_uses, remaining_uses,
                expires_at_utc, status, created_at_utc
            FROM enrollment_tokens
            WHERE {" AND ".join(where)}
            ORDER BY created_at_utc DESC, id DESC
            LIMIT %s
            """,
            (*params, page_size + 1),
        )
        rows = cur.fetchall()
        has_more = len(rows) > page_size
        page_rows = rows[:page_size] if has_more else rows
        data: list[dict[str, Any]] = [_row_to_metadata(r, now=now).__dict__ for r in page_rows]

        next_cursor: str | None = None
        if has_more and page_rows:
            last = page_rows[-1]
            last_id = last[0]
            last_created_at = last[10]
            if isinstance(last_id, str) and isinstance(last_created_at, datetime):
                next_cursor = _create_cursor(
                    cur,
                    tenant_id=tenant_id,
                    partner_id=partner_id,
                    created_at_utc=last_created_at,
                    token_id=last_id,
                )

        cur.execute(
            """
            SELECT COUNT(1)::int
            FROM enrollment_tokens
            WHERE tenant_id = %s AND partner_id = %s
              AND (expires_at_utc IS NULL OR expires_at_utc > %s)
            """,
            (tenant_id, partner_id, now),
        )
        total = int(cur.fetchone()[0] or 0)
        conn.commit()

    return json_response(
        HTTPStatus.OK,
        {
            "data": data,
            "total_count": total,
            "next_cursor": next_cursor,
        },
    )


def _handle_get(event: LambdaEvent, token_id: str) -> LambdaResponse:
    with get_connection() as conn, conn.cursor() as cur:
        now = datetime.now(timezone.utc)
        cur.execute(
            """
            SELECT tenant_id, partner_id
            FROM enrollment_tokens
            WHERE id = %s
            """,
            (token_id,),
        )
        owner = cur.fetchone()
        if not owner:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")
        tenant_id, expected_partner_id = owner
        if not isinstance(tenant_id, str) or not isinstance(expected_partner_id, str):
            return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, "Invalid token record")

        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)
        if partner_id != expected_partner_id:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")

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


def _handle_delete(event: LambdaEvent, token_id: str) -> LambdaResponse:
    """DELETE /v1/enrollment-tokens/{token_id}"""

    with get_connection() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT tenant_id, partner_id
            FROM enrollment_tokens
            WHERE id = %s
            """,
            (token_id,),
        )
        owner = cur.fetchone()
        if not owner:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")
        tenant_id, expected_partner_id = owner
        if not isinstance(tenant_id, str) or not isinstance(expected_partner_id, str):
            return error_response(HTTPStatus.INTERNAL_SERVER_ERROR, "Invalid token record")

        try:
            partner_id = _authorize_partner_tenant(cur, event=event, tenant_id=tenant_id)
        except PermissionError as exc:
            return error_response(HTTPStatus.UNAUTHORIZED, str(exc))
        except AuthError as exc:
            return error_response(exc.status, exc.message)
        if partner_id != expected_partner_id:
            return error_response(HTTPStatus.NOT_FOUND, "Token not found")

        cur.execute(
            """
            UPDATE enrollment_tokens
            SET status = 'revoked'
            WHERE id = %s AND tenant_id = %s AND partner_id = %s
            """,
            (token_id, tenant_id, partner_id),
        )
        conn.commit()
    return {"statusCode": HTTPStatus.NO_CONTENT.value, "headers": {}, "body": ""}


def _handle_revoke_legacy(event: LambdaEvent, token_id: str) -> LambdaResponse:
    """POST /v1/enrollment-tokens/{token_id}/revoke (deprecated alias)."""
    # Back-compat: allow clients that still send tenant_id in body/query, but it is no longer required.
    return _handle_delete(event, token_id)


def handler(event: LambdaEvent, _context: Any) -> LambdaResponse:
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
            if method == "DELETE" and len(parts) == 3:
                return _handle_delete(event, token_id)
            if method == "POST" and len(parts) == 4 and parts[3] == "revoke":
                return _handle_revoke_legacy(event, token_id)

    return error_response(HTTPStatus.NOT_FOUND, "Not found")