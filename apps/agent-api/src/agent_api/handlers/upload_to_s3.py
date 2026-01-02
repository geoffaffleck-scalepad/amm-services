import gzip
import io
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List

from ..aws_clients import get_aws_config, get_s3_client
from ..db import get_connection
from ..logging_config import configure_logging

configure_logging()
logger = logging.getLogger(__name__)


def _gzip_bytes(data: bytes) -> bytes:
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode="wb") as gz:
        gz.write(data)
    return out.getvalue()


def handler(event: Dict[str, Any], _context: Any) -> None:
    """SQS -> Lambda: write raw agent upload payloads to S3 and record uploads.

    This function is triggered by SQS events containing messages produced by
    the /v1/upload Lambda.
    """
    aws_cfg = get_aws_config()
    s3_client = get_s3_client()

    records: List[Dict[str, Any]] = event.get("Records", [])
    now = datetime.now(timezone.utc)

    with get_connection() as conn, conn.cursor() as cur:
        for record in records:
            body = json.loads(record["body"])
            tenant_id = body["tenant_id"]
            partner_id = body["partner_id"]
            device_id = body["device_id"]
            upload_id = body["upload_id"]
            schema_version = body["schema_version"]
            idempotency_key = body["idempotency_key"]
            payload = body["payload"]

            ingest_date = now.date().isoformat()
            s3_key = (
                f"ingest_date={ingest_date}/tenant_id={tenant_id}/"
                f"device_id={device_id}/upload_id={upload_id}.json.gz"
            )

            # Gzip and upload to S3
            raw_json = json.dumps(payload, separators=(",", ":"), default=str).encode("utf-8")
            gzipped = _gzip_bytes(raw_json)
            try:
                s3_client.put_object(
                    Bucket=aws_cfg.usage_bucket,
                    Key=s3_key,
                    Body=gzipped,
                    ContentType="application/json",
                    ContentEncoding="gzip",
                )
            except Exception:
                # Best-effort: record a failed status for this upload, then
                # re-raise so SQS/Lambda redrive and DLQ semantics still apply.
                logger.exception(
                    "[upload_to_s3] Error uploading to S3 for upload_id=%s device_id=%s",
                    upload_id,
                    device_id,
                )
                try:
                    with get_connection() as fail_conn, fail_conn.cursor() as fail_cur:
                        fail_cur.execute(
                            """
                            INSERT INTO usage_uploads (
                                id, tenant_id, partner_id, device_id,
                                schema_version,
                                ingest_date,
                                s3_key,
                                received_at_utc,
                                status
                            )
                            VALUES (%s, %s, %s, %s,
                                    %s,
                                    %s,
                                    %s,
                                    %s,
                                    'failed')
                            ON CONFLICT (id) DO UPDATE
                            SET s3_key = EXCLUDED.s3_key,
                                ingest_date = EXCLUDED.ingest_date,
                                received_at_utc = EXCLUDED.received_at_utc,
                                status = EXCLUDED.status
                            """,
                            (
                                upload_id,
                                tenant_id,
                                partner_id,
                                device_id,
                                schema_version,
                                ingest_date,
                                s3_key,
                                now,
                            ),
                        )
                        fail_cur.execute(
                            """
                            UPDATE usage_idempotency
                            SET status = 'failed',
                                last_updated_at_utc = %s
                            WHERE device_id = %s AND idempotency_key = %s
                            """,
                            (now, device_id, idempotency_key),
                        )
                        fail_conn.commit()
                except Exception:
                    logger.exception(
                        "[upload_to_s3] Error recording failed status for upload_id=%s device_id=%s",
                        upload_id,
                        device_id,
                    )

                raise

            # Record upload metadata for successful S3 write
            cur.execute(
                """
                INSERT INTO usage_uploads (
                    id, tenant_id, partner_id, device_id,
                    schema_version,
                    ingest_date,
                    s3_key,
                    received_at_utc,
                    status
                )
                VALUES (%s, %s, %s, %s,
                        %s,
                        %s,
                        %s,
                        %s,
                        'pending')
                ON CONFLICT (id) DO UPDATE
                SET s3_key = EXCLUDED.s3_key,
                    ingest_date = EXCLUDED.ingest_date,
                    received_at_utc = EXCLUDED.received_at_utc,
                    status = EXCLUDED.status
                """,
                (
                    upload_id,
                    tenant_id,
                    partner_id,
                    device_id,
                    schema_version,
                    ingest_date,
                    s3_key,
                    now,
                ),
            )

            # Mark idempotency as completed
            cur.execute(
                """
                UPDATE usage_idempotency
                SET status = 'completed',
                    last_updated_at_utc = %s
                WHERE device_id = %s AND idempotency_key = %s
                """,
                (now, device_id, idempotency_key),
            )

        conn.commit()
