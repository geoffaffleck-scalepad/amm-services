"""Tests for the heartbeat handler and processor."""

import json
from datetime import datetime
from http import HTTPStatus
from unittest.mock import MagicMock, patch

import pytest

from agent_api.handlers import heartbeat, heartbeat_processor


@pytest.fixture
def mock_token_record():
    """Return a mock DeviceTokenRecord."""
    from agent_api.domain.auth import DeviceTokenRecord

    return DeviceTokenRecord(
        device_id="d_test123",
        tenant_id="tenant_abc",
        partner_id="partner_xyz",
        status="active",
    )


@pytest.fixture
def valid_heartbeat_body():
    """Return a valid heartbeat request body."""
    return {
        "device_id": "d_test123",
        "generated_at_utc": "2026-01-16T12:00:00Z",
    }


@pytest.fixture
def mock_event(valid_heartbeat_body):
    """Return a mock Lambda event."""
    return {
        "body": json.dumps(valid_heartbeat_body),
        "headers": {"Authorization": "Bearer devtok_test123"},
        "httpMethod": "POST",
        "path": "/v1/heartbeat",
    }


@pytest.fixture
def mock_aws_config():
    """Return a mock AWS config."""
    from agent_api.config import AwsConfig

    return AwsConfig(
        region="us-east-2",
        usage_bucket="test-bucket",
        usage_queue_url="https://sqs.us-east-2.amazonaws.com/123/usage-queue",
        heartbeat_queue_url="https://sqs.us-east-2.amazonaws.com/123/heartbeat-queue",
        sqs_endpoint_url=None,
        s3_endpoint_url=None,
    )


@pytest.fixture
def mock_aws_config_no_heartbeat_queue():
    """Return a mock AWS config without heartbeat queue."""
    from agent_api.config import AwsConfig

    return AwsConfig(
        region="us-east-2",
        usage_bucket="test-bucket",
        usage_queue_url="https://sqs.us-east-2.amazonaws.com/123/usage-queue",
        heartbeat_queue_url=None,
        sqs_endpoint_url=None,
        s3_endpoint_url=None,
    )


class TestHeartbeatHandler:
    """Tests for heartbeat.handler()."""

    def test_missing_authorization_header(self):
        """Should return 401 when Authorization header is missing."""
        event = {
            "body": "{}",
            "headers": {},
            "httpMethod": "POST",
        }

        result = heartbeat.handler(event, None)

        assert result["statusCode"] == HTTPStatus.UNAUTHORIZED.value
        body = json.loads(result["body"])
        assert "Missing Authorization header" in body["errors"][0]["detail"]

    def test_invalid_json_body(self):
        """Should return 400 when body is not valid JSON."""
        event = {
            "body": "not json",
            "headers": {"Authorization": "Bearer token123"},
            "httpMethod": "POST",
        }

        result = heartbeat.handler(event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "Invalid JSON body" in body["errors"][0]["detail"]

    def test_missing_device_id(self, mock_event):
        """Should return 400 when device_id is missing."""
        mock_event["body"] = json.dumps({"generated_at_utc": "2026-01-16T12:00:00Z"})

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "device_id is required" in body["errors"][0]["detail"]

    def test_missing_generated_at_utc(self, mock_event):
        """Should return 400 when generated_at_utc is missing."""
        mock_event["body"] = json.dumps({"device_id": "d_test123"})

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "generated_at_utc is required" in body["errors"][0]["detail"]

    def test_invalid_generated_at_utc_format(self, mock_event):
        """Should return 400 when generated_at_utc is not a valid timestamp."""
        mock_event["body"] = json.dumps(
            {
                "device_id": "d_test123",
                "generated_at_utc": "not-a-timestamp",
            }
        )

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "valid RFC3339 timestamp" in body["errors"][0]["detail"]

    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_invalid_device_token(self, mock_get_connection, mock_event):
        """Should return 401 when device token is invalid."""
        from agent_api.domain.auth import AuthError

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            side_effect=AuthError(HTTPStatus.UNAUTHORIZED, "Invalid device token"),
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.UNAUTHORIZED.value
        body = json.loads(result["body"])
        assert "Invalid device token" in body["errors"][0]["detail"]

    @patch("agent_api.handlers.heartbeat.get_sqs_client")
    @patch("agent_api.handlers.heartbeat.get_aws_config")
    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_successful_heartbeat_enqueues_to_sqs(
        self,
        mock_get_connection,
        mock_get_aws_config,
        mock_get_sqs_client,
        mock_event,
        mock_token_record,
        mock_aws_config,
    ):
        """Should return 200 and enqueue heartbeat to SQS with generated_at_utc."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        mock_get_aws_config.return_value = mock_aws_config
        mock_sqs = MagicMock()
        mock_get_sqs_client.return_value = mock_sqs

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.OK.value
        body = json.loads(result["body"])
        assert body["ok"] is True
        assert "received_at_utc" in body

        # Verify SQS send_message was called with generated_at_utc
        mock_sqs.send_message.assert_called_once()
        call_args = mock_sqs.send_message.call_args
        assert call_args[1]["QueueUrl"] == mock_aws_config.heartbeat_queue_url
        message_body = json.loads(call_args[1]["MessageBody"])
        assert message_body["device_id"] == "d_test123"
        assert "generated_at_utc" in message_body

    @patch("agent_api.handlers.heartbeat.get_aws_config")
    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_returns_503_when_queue_not_configured(
        self,
        mock_get_connection,
        mock_get_aws_config,
        mock_event,
        mock_token_record,
        mock_aws_config_no_heartbeat_queue,
    ):
        """Should return 503 when heartbeat queue is not configured."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        mock_get_aws_config.return_value = mock_aws_config_no_heartbeat_queue

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.SERVICE_UNAVAILABLE.value
        body = json.loads(result["body"])
        assert "not configured" in body["errors"][0]["detail"]

    @patch("agent_api.handlers.heartbeat.get_sqs_client")
    @patch("agent_api.handlers.heartbeat.get_aws_config")
    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_returns_503_when_sqs_fails(
        self,
        mock_get_connection,
        mock_get_aws_config,
        mock_get_sqs_client,
        mock_event,
        mock_token_record,
        mock_aws_config,
    ):
        """Should return 503 when SQS send fails."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        mock_get_aws_config.return_value = mock_aws_config
        mock_sqs = MagicMock()
        mock_sqs.send_message.side_effect = Exception("SQS error")
        mock_get_sqs_client.return_value = mock_sqs

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.SERVICE_UNAVAILABLE.value
        body = json.loads(result["body"])
        assert "Failed to process heartbeat" in body["errors"][0]["detail"]


class TestHeartbeatProcessor:
    """Tests for heartbeat_processor.handler()."""

    @pytest.fixture
    def mock_sqs_event(self):
        """Return a mock SQS event with heartbeat messages."""
        return {
            "Records": [
                {
                    "messageId": "msg-1",
                    "body": json.dumps(
                        {
                            "device_id": "d_device1",
                            "generated_at_utc": "2026-01-16T12:00:00+00:00",
                        }
                    ),
                },
                {
                    "messageId": "msg-2",
                    "body": json.dumps(
                        {
                            "device_id": "d_device2",
                            "generated_at_utc": "2026-01-16T12:01:00+00:00",
                        }
                    ),
                },
            ]
        }

    def test_empty_records(self):
        """Should return empty failures for empty records."""
        result = heartbeat_processor.handler({"Records": []}, None)
        assert result == {"batchItemFailures": []}

    def test_no_records_key(self):
        """Should return empty failures when no Records key."""
        result = heartbeat_processor.handler({}, None)
        assert result == {"batchItemFailures": []}

    @patch("agent_api.handlers.heartbeat_processor.get_connection")
    def test_processes_batch_of_heartbeats(self, mock_get_connection, mock_sqs_event):
        """Should update last_seen_at_utc for each device in batch."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        result = heartbeat_processor.handler(mock_sqs_event, None)

        assert result == {"batchItemFailures": []}

        # Verify execute_values was called (batch update)
        mock_conn.commit.assert_called_once()

    @patch("agent_api.handlers.heartbeat_processor.get_connection")
    def test_skips_messages_without_device_id(self, mock_get_connection):
        """Should skip messages missing device_id (no DB update, no failure)."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        event = {
            "Records": [
                {
                    "messageId": "msg-1",
                    "body": json.dumps({"generated_at_utc": "2026-01-16T12:00:00Z"}),
                },
            ]
        }

        result = heartbeat_processor.handler(event, None)

        # Skipped messages are not failures (they're just ignored)
        assert result == {"batchItemFailures": []}

    @patch("agent_api.handlers.heartbeat_processor.get_connection")
    def test_skips_messages_without_generated_at_utc(self, mock_get_connection):
        """Should skip messages missing generated_at_utc (no DB update, no failure)."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        event = {
            "Records": [
                {
                    "messageId": "msg-1",
                    "body": json.dumps({"device_id": "d_device1"}),
                },
            ]
        }

        result = heartbeat_processor.handler(event, None)

        # Skipped messages are not failures (they're just ignored)
        assert result == {"batchItemFailures": []}

    @patch("agent_api.handlers.heartbeat_processor.get_connection")
    def test_skips_messages_with_invalid_generated_at_utc(self, mock_get_connection):
        """Should skip messages with invalid generated_at_utc (no DB update, no failure)."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        event = {
            "Records": [
                {
                    "messageId": "msg-1",
                    "body": json.dumps(
                        {
                            "device_id": "d_device1",
                            "generated_at_utc": "not-a-timestamp",
                        }
                    ),
                },
            ]
        }

        result = heartbeat_processor.handler(event, None)

        # Skipped messages are not failures (they're just ignored)
        assert result == {"batchItemFailures": []}

    @patch("agent_api.handlers.heartbeat_processor.get_connection")
    def test_handles_z_suffix_timestamp(self, mock_get_connection):
        """Should handle timestamps with Z suffix."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        event = {
            "Records": [
                {
                    "messageId": "msg-1",
                    "body": json.dumps(
                        {
                            "device_id": "d_device1",
                            "generated_at_utc": "2026-01-16T12:00:00Z",
                        }
                    ),
                },
            ]
        }

        result = heartbeat_processor.handler(event, None)

        assert result == {"batchItemFailures": []}
        mock_conn.commit.assert_called_once()
