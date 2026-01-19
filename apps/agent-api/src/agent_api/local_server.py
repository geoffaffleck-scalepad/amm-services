import gzip
import json
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import Response

from .handlers import (
    devices_register,
    enrollment_tokens,
    heartbeat,
    installation_logs,
    upload,
)
from .logging_config import configure_logging
from .utils import LambdaEvent, LambdaResponse

configure_logging()
app = FastAPI(title="Agent API (local)")


def _build_event(request: Request, body: bytes) -> LambdaEvent:
    """Construct a minimal API Gateway-like event for our Lambda handlers.

    The real API Gateway/Lambda integration will give us a UTF-8 JSON string
    body. When running locally, agents may send gzip-compressed payloads with
    Content-Encoding: gzip; handle that transparently here.
    """
    headers = {k: v for k, v in request.headers.items()}
    content_encoding = headers.get("content-encoding", "").lower()

    if body and content_encoding in ("gzip", "x-gzip"):
        try:
            body_text = gzip.decompress(body).decode("utf-8")
        except Exception:
            # Fall back to raw decode so the handler can at least return a 400.
            body_text = body.decode("utf-8", errors="ignore")
        # We have already decompressed the body; remove the header so
        # downstream parsing does not attempt to decompress again.
        headers.pop("content-encoding", None)
        headers.pop("Content-Encoding", None)
    else:
        body_text = body.decode("utf-8") if body else ""

    local_claims_json = None
    for key, value in headers.items():
        if key.lower() == "x-local-authorizer-claims":
            local_claims_json = value
            break

    request_context: dict[str, Any] = {}
    if local_claims_json:
        try:
            request_context = {
                "authorizer": {"jwt": {"claims": json.loads(local_claims_json)}}
            }
        except Exception:
            # Leave requestContext empty; handlers will respond with 401/403 as appropriate.
            request_context = {}

    return {
        "body": body_text,
        "isBase64Encoded": False,
        "headers": headers,
        "httpMethod": request.method,
        "path": request.url.path,
        "queryStringParameters": dict(request.query_params) or None,
        # When running locally, allow callers to provide a JSON string of
        # authorizer claims for endpoints that expect API Gateway Cognito auth.
        # Example:
        #   X-Local-Authorizer-Claims: {"sub":"<cognito_user_sub>"}
        "requestContext": request_context,
    }


def _to_response(lambda_result: LambdaResponse) -> Response:
    status_code = int(lambda_result.get("statusCode", 200))
    body = lambda_result.get("body", "")
    headers = lambda_result.get("headers") or {}
    return Response(content=body, status_code=status_code, headers=headers)


@app.post("/v1/enrollment-tokens")
async def post_enrollment_tokens(request: Request) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = enrollment_tokens.handler(event, None)
    return _to_response(result)


@app.get("/v1/enrollment-tokens")
async def get_enrollment_tokens(request: Request) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = enrollment_tokens.handler(event, None)
    return _to_response(result)


@app.get("/v1/enrollment-tokens/{token_id}")
async def get_enrollment_token_details(request: Request, token_id: str) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = enrollment_tokens.handler(event, None)
    return _to_response(result)


@app.delete("/v1/enrollment-tokens/{token_id}")
async def delete_enrollment_token(request: Request, token_id: str) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = enrollment_tokens.handler(event, None)
    return _to_response(result)


@app.post("/v1/enrollment-tokens/{token_id}/revoke")
async def post_enrollment_token_revoke(request: Request, token_id: str) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = enrollment_tokens.handler(event, None)
    return _to_response(result)


@app.post("/v1/devices/register")
async def post_devices_register(request: Request) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = devices_register.handler(event, None)
    return _to_response(result)


@app.post("/v1/upload")
async def post_upload(request: Request) -> Response:
    body = await request.body()
    event = _build_event(request, body)
    result = upload.handler(event, None)
    return _to_response(result)


@app.post("/v1/heartbeat")
async def post_heartbeat(request: Request) -> Response:
    """Handle device heartbeat requests."""
    body = await request.body()
    event = _build_event(request, body)
    result = heartbeat.handler(event, None)
    return _to_response(result)


@app.post("/v1/installation-logs/presigned-url")
async def post_installation_logs_presigned_url(request: Request) -> Response:
    """Generate a presigned URL for uploading installation logs."""
    body = await request.body()
    event = _build_event(request, body)
    result = installation_logs.handler(event, None)
    return _to_response(result)
