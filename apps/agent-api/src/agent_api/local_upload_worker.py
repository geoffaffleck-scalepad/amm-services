import logging
import time
from typing import Any, Dict, List

from botocore.exceptions import ClientError

from .aws_clients import get_aws_config, get_sqs_client
from .handlers import upload_to_s3
from .logging_config import configure_logging

logger = logging.getLogger(__name__)


def _process_messages(messages: List[Dict[str, Any]]) -> None:
    """Invoke the upload_to_s3 Lambda handler with a batch of messages."""
    event = {"Records": [{"body": m["Body"]} for m in messages]}
    # We ignore the return value since the handler is fire-and-forget.
    upload_to_s3.handler(event, None)


def main() -> None:
    configure_logging()
    aws_cfg = get_aws_config()
    sqs_client = get_sqs_client()
    queue_url = aws_cfg.usage_queue_url

    logger.info("[upload_worker] Starting SQS polling loop for %s", queue_url)
    while True:
        try:
            resp = sqs_client.receive_message(
                QueueUrl=queue_url,
                MaxNumberOfMessages=10,
                WaitTimeSeconds=20,
            )
        except ClientError:
            # LocalStack can occasionally return a 500 during startup or when
            # parsing requests; treat this as transient and retry.
            logger.warning("[upload_worker] Error receiving messages", exc_info=True)
            time.sleep(5)
            continue

        messages = resp.get("Messages", [])
        if not messages:
            continue

        _process_messages(messages)

        # Delete messages after successful processing
        entries = [{"Id": m["MessageId"], "ReceiptHandle": m["ReceiptHandle"]} for m in messages]
        sqs_client.delete_message_batch(QueueUrl=queue_url, Entries=entries)


if __name__ == "__main__":
    main()
