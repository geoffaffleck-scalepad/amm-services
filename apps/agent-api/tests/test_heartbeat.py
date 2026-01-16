"""Tests for the heartbeat handler."""

import json
from datetime import datetime, timezone
from http import HTTPStatus
from unittest.mock import MagicMock, patch

import pytest

from agent_api.handlers import heartbeat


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
        "generated_at_utc": "2026-01-16T12:00:00.123456789Z",
        "device_id": "d_test123",
        "agent_version": "1.0.0",
        "user_identity": {
            "user_key": "501",
            "username": "testuser",
            "join_type": "mdm_enrolled",
        },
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
        body = json.loads(mock_event["body"])
        del body["device_id"]
        mock_event["body"] = json.dumps(body)

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "device_id is required" in body["errors"][0]["detail"]

    def test_missing_agent_version(self, mock_event):
        """Should return 400 when agent_version is missing."""
        body = json.loads(mock_event["body"])
        del body["agent_version"]
        mock_event["body"] = json.dumps(body)

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "agent_version is required" in body["errors"][0]["detail"]

    def test_missing_generated_at_utc(self, mock_event):
        """Should return 400 when generated_at_utc is missing."""
        body = json.loads(mock_event["body"])
        del body["generated_at_utc"]
        mock_event["body"] = json.dumps(body)

        result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.BAD_REQUEST.value
        body = json.loads(result["body"])
        assert "generated_at_utc is required" in body["errors"][0]["detail"]

    def test_invalid_generated_at_utc_format(self, mock_event):
        """Should return 400 when generated_at_utc is not a valid timestamp."""
        body = json.loads(mock_event["body"])
        body["generated_at_utc"] = "not-a-timestamp"
        mock_event["body"] = json.dumps(body)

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

    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_successful_heartbeat(
        self, mock_get_connection, mock_event, mock_token_record
    ):
        """Should return 200 and store heartbeat on success."""
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.OK.value
        body = json.loads(result["body"])
        assert body["ok"] is True
        assert "received_at_utc" in body

        # Verify INSERT was called for heartbeats
        insert_calls = [
            call
            for call in mock_cursor.execute.call_args_list
            if "INSERT INTO heartbeats" in str(call)
        ]
        assert len(insert_calls) == 1

        # Verify UPDATE was called for devices
        update_calls = [
            call
            for call in mock_cursor.execute.call_args_list
            if "UPDATE devices" in str(call)
        ]
        assert len(update_calls) == 1

        # Verify commit was called
        mock_conn.commit.assert_called_once()

    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_heartbeat_without_user_identity(
        self, mock_get_connection, mock_event, mock_token_record
    ):
        """Should accept heartbeat without user_identity."""
        body = json.loads(mock_event["body"])
        del body["user_identity"]
        mock_event["body"] = json.dumps(body)

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.OK.value
        body = json.loads(result["body"])
        assert body["ok"] is True

    @patch("agent_api.handlers.heartbeat.get_connection")
    def test_heartbeat_with_partial_user_identity(
        self, mock_get_connection, mock_event, mock_token_record
    ):
        """Should accept heartbeat with partial user_identity fields."""
        body = json.loads(mock_event["body"])
        body["user_identity"] = {"user_key": "501"}  # Only user_key provided
        mock_event["body"] = json.dumps(body)

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_connection.return_value = mock_conn

        with patch(
            "agent_api.handlers.heartbeat.resolve_device_token",
            return_value=mock_token_record,
        ):
            result = heartbeat.handler(mock_event, None)

        assert result["statusCode"] == HTTPStatus.OK.value
