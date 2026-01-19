"""SQS Lambda handler for processing heartbeat messages.

This handler processes batches of heartbeat messages from SQS and updates
the last_seen_at_utc timestamp on the corresponding devices.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict

from ..db import get_connection
from ..logging_config import configure_logging

configure_logging()
logger = logging.getLogger(__name__)


def _parse_datetime(value: str) -> datetime:
    """Parse an ISO format datetime string."""
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    return datetime.fromisoformat(value)


def handler(event: Dict[str, Any], _context: Any) -> Dict[str, Any]:
    """Process a batch of heartbeat messages from SQS.

    Each message contains:
    - device_id: The device to update
    - generated_at_utc: When the heartbeat was generated on the device

    Updates the last_seen_at_utc timestamp for each device using the
    device-reported generated_at_utc.
    """
    records = event.get("Records", [])
    if not records:
        logger.info("[heartbeat_processor] No records to process")
        return {"batchItemFailures": []}

    logger.info("[heartbeat_processor] Processing %d heartbeat(s)", len(records))

    failed_message_ids = []

    with get_connection() as conn, conn.cursor() as cur:
        for record in records:
            message_id = record.get("messageId", "unknown")
            try:
                body = json.loads(record.get("body", "{}"))
                device_id = body.get("device_id")
                generated_at_utc_str = body.get("generated_at_utc")

                if not device_id:
                    logger.warning(
                        "[heartbeat_processor] Message %s missing device_id, skipping",
                        message_id,
                    )
                    continue

                if not generated_at_utc_str:
                    logger.warning(
                        "[heartbeat_processor] Message %s missing generated_at_utc, skipping",
                        message_id,
                    )
                    continue

                # Parse the generated timestamp
                try:
                    generated_at_utc = _parse_datetime(generated_at_utc_str)
                except ValueError:
                    logger.warning(
                        "[heartbeat_processor] Message %s has invalid generated_at_utc, skipping",
                        message_id,
                    )
                    continue

                # Update the device's last_seen_at_utc
                cur.execute(
                    """
                    UPDATE devices
                    SET last_seen_at_utc = %s
                    WHERE id = %s
                    """,
                    (generated_at_utc, device_id),
                )

                logger.debug(
                    "[heartbeat_processor] Updated device=%s last_seen_at_utc=%s",
                    device_id,
                    generated_at_utc,
                )

            except Exception:
                logger.exception(
                    "[heartbeat_processor] Failed to process message %s", message_id
                )
                failed_message_ids.append({"itemIdentifier": message_id})

        conn.commit()

    processed_count = len(records) - len(failed_message_ids)
    logger.info(
        "[heartbeat_processor] Completed: %d processed, %d failed",
        processed_count,
        len(failed_message_ids),
    )

    # Return failed messages for SQS partial batch failure handling
    return {"batchItemFailures": failed_message_ids}
