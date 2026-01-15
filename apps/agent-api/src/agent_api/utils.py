import base64
import gzip
import json
from dataclasses import asdict, is_dataclass
from http import HTTPStatus
from typing import Any, Dict, Mapping, TypedDict
from urllib.parse import parse_qs

LambdaEvent = Mapping[str, Any]


class LambdaResponse(TypedDict):
    statusCode: int
    headers: Dict[str, str]
    body: str


def get_header(event: LambdaEvent, name: str) -> str | None:
    headers = event.get("headers") or {}
    wanted = name.lower()
    for key, value in headers.items():
        if key.lower() == wanted:
            return value
    return None


def parse_json_body(event: LambdaEvent) -> Dict[str, Any]:
    """Parse the JSON body from an API Gateway/Lambda-style event.

    Supports both plain-text JSON and base64-encoded bodies. If Content-Encoding: gzip
    is present, the body will be transparently decompressed. This matches the behaviour
    expected by the desktop agent, which sends gzip-compressed JSON payloads.
    """
    raw_body = event.get("body") or ""
    headers = event.get("headers") or {}
    content_encoding = (
        headers.get("content-encoding") or headers.get("Content-Encoding") or ""
    ).lower()

    # Start with bytes so we can optionally decompress.
    if event.get("isBase64Encoded"):
        body_bytes = base64.b64decode(raw_body)
    else:
        if isinstance(raw_body, str):
            body_bytes = raw_body.encode("utf-8", errors="ignore")
        else:
            body_bytes = bytes(raw_body)

    # Handle gzip-compressed payloads (e.g. from the agent).
    if body_bytes and content_encoding in ("gzip", "x-gzip"):
        try:
            body_bytes = gzip.decompress(body_bytes)
        except Exception:
            # If decompression fails, fall back to the original bytes;
            # JSON parsing will raise a ValueError which the caller converts
            # into a 400 for invalid JSON.
            pass

    body_text = body_bytes.decode("utf-8", errors="ignore") if body_bytes else ""
    if not body_text.strip():
        return {}

    return json.loads(body_text)


def json_response(
    status: HTTPStatus,
    body: Any,
    headers: Dict[str, str] | None = None,
) -> LambdaResponse:
    if is_dataclass(body):
        body = asdict(body)
    if headers is None:
        headers = {}
    headers.setdefault("Content-Type", "application/json")
    return {
        "statusCode": status.value,
        "headers": headers,
        "body": json.dumps(body, default=str),
    }

def _default_error_code(status: HTTPStatus) -> str:
    if status == HTTPStatus.BAD_REQUEST:
        return "VALIDATION_ERROR"
    if status == HTTPStatus.UNAUTHORIZED:
        return "UNAUTHENTICATED"
    if status == HTTPStatus.PAYMENT_REQUIRED:
        return "PAYMENT_REQUIRED"
    if status == HTTPStatus.FORBIDDEN:
        return "FORBIDDEN"
    if status == HTTPStatus.NOT_FOUND:
        return "NOT_FOUND"
    if status == HTTPStatus.CONFLICT:
        return "CONFLICT"
    if status == HTTPStatus.UNPROCESSABLE_ENTITY:
        return "UNPROCESSABLE_ENTITY"
    if status == HTTPStatus.TOO_MANY_REQUESTS:
        return "RATE_LIMITED"
    if status == HTTPStatus.SERVICE_UNAVAILABLE:
        return "SERVICE_UNAVAILABLE"
    if status.value >= 500:
        return "INTERNAL_ERROR"
    return "REQUEST_FAILED"


def _default_error_title(code: str) -> str:
    return {
        "VALIDATION_ERROR": "Validation error",
        "UNAUTHENTICATED": "Unauthorized",
        "PAYMENT_REQUIRED": "Payment required",
        "FORBIDDEN": "Forbidden",
        "NOT_FOUND": "Not found",
        "CONFLICT": "Conflict",
        "UNPROCESSABLE_ENTITY": "Unprocessable entity",
        "RATE_LIMITED": "Too many requests",
        "SERVICE_UNAVAILABLE": "Service unavailable",
        "INTERNAL_ERROR": "Internal error",
        "REQUEST_FAILED": "Request failed",
    }.get(code, "Request failed")


def error_response(
    status: HTTPStatus,
    detail: str,
    *,
    code: str | None = None,
    title: str | None = None,
) -> LambdaResponse:
    error_code = code or _default_error_code(status)
    error_title = title or _default_error_title(error_code)
    return json_response(
        status,
        {"errors": [{"code": error_code, "title": error_title, "detail": detail}]},
    )


def get_authorization_token(event: LambdaEvent) -> str | None:
    auth_header = get_header(event, "authorization")
    if not auth_header:
        return None
    if auth_header.lower().startswith("bearer "):
        # Some clients accidentally add extra whitespace after "Bearer".
        # Normalize defensively so token hashing matches what we store in DB.
        return auth_header[7:].strip()
    return auth_header.strip()


def get_query_param(event: LambdaEvent, name: str) -> str | None:
    """Get a query param from either v1 or v2 API Gateway style events."""
    params = event.get("queryStringParameters")
    if isinstance(params, dict):
        value = params.get(name)
        if isinstance(value, str) and value != "":
            return value
        return None

    # HTTP API v2 sometimes provides rawQueryString.
    raw_qs = event.get("rawQueryString")
    if isinstance(raw_qs, str) and raw_qs:
        parsed = parse_qs(raw_qs, keep_blank_values=True)
        values = parsed.get(name)
        if values:
            first = values[0]
            return first if first != "" else None
    return None


def get_request_path(event: LambdaEvent) -> str:
    """Get request path from either v1 or v2 API Gateway style events."""
    raw_path = event.get("rawPath")
    if isinstance(raw_path, str) and raw_path:
        return raw_path
    path = event.get("path")
    if isinstance(path, str) and path:
        return path
    rc = event.get("requestContext") or {}
    if isinstance(rc, dict):
        http = rc.get("http") or {}
        if isinstance(http, dict):
            p = http.get("path")
            if isinstance(p, str) and p:
                return p
    return ""


def get_request_method(event: LambdaEvent) -> str:
    """Get HTTP method from either v1 or v2 API Gateway style events."""
    method = event.get("httpMethod")
    if isinstance(method, str) and method:
        return method.upper()
    rc = event.get("requestContext") or {}
    if isinstance(rc, dict):
        http = rc.get("http") or {}
        if isinstance(http, dict):
            m = http.get("method")
            if isinstance(m, str) and m:
                return m.upper()
    return ""