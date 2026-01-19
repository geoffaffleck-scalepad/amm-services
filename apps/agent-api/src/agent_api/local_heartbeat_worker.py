"""Local SQS worker for processing heartbeat messages.

This worker polls the heartbeat SQS queue and invokes the heartbeat_processor
handler, simulating how AWS Lambda would process SQS events in production.
"""

import logging
import time
from typing import Any, Dict, List

from botocore.exceptions import ClientError

from .aws_clients import get_aws_config, get_sqs_client
from .handlers import heartbeat_processor
from .logging_config import configure_logging

logger = logging.getLogger(__name__)


def _process_messages(messages: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Invoke the heartbeat_processor Lambda handler with a batch of messages."""
    event = {
        "Records": [{"messageId": m["MessageId"], "body": m["Body"]} for m in messages]
    }
    return heartbeat_processor.handler(event, None)


def main() -> None:
    configure_logging()
    aws_cfg = get_aws_config()
    sqs_client = get_sqs_client()
    queue_url = aws_cfg.heartbeat_queue_url

    if not queue_url:
        logger.error("[heartbeat_worker] HEARTBEAT_QUEUE_URL is not configured")
        return

    logger.info("[heartbeat_worker] Starting SQS polling loop for %s", queue_url)
    while True:
        try:
            resp = sqs_client.receive_message(
                QueueUrl=queue_url,
                MaxNumberOfMessages=10,
                WaitTimeSeconds=20,
            )
        except ClientError:
            logger.warning("[heartbeat_worker] Error receiving messages", exc_info=True)
            time.sleep(5)
            continue

        messages = resp.get("Messages", [])
        if not messages:
            continue

        result = _process_messages(messages)

        # Get message IDs that failed processing
        failed_ids = {f["itemIdentifier"] for f in result.get("batchItemFailures", [])}

        # Delete only successfully processed messages
        entries = [
            {"Id": m["MessageId"], "ReceiptHandle": m["ReceiptHandle"]}
            for m in messages
            if m["MessageId"] not in failed_ids
        ]

        if entries:
            sqs_client.delete_message_batch(QueueUrl=queue_url, Entries=entries)
            logger.info(
                "[heartbeat_worker] Deleted %d processed messages", len(entries)
            )


if __name__ == "__main__":
    main()
