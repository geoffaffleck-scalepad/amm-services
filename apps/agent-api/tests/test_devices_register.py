"""Unit tests for device registration handler."""

import json
from datetime import datetime, timezone
from http import HTTPStatus
from unittest.mock import MagicMock, call, patch

import pytest


class TestDeviceRegisterRequest:
    """Tests for DeviceRegisterRequest validation."""

    def test_valid_request_minimal(self):
        """Test minimal valid request."""
        from agent_api.handlers.devices_register import DeviceRegisterRequest

        req = DeviceRegisterRequest(agent_version="1.0.0", os="Windows")
        assert req.agent_version == "1.0.0"
        assert req.os == "Windows"
        assert req.device_id is None
        assert req.user_key is None
        assert req.username is None

    def test_valid_request_with_user(self):
        """Test request with user information."""
        from agent_api.handlers.devices_register import DeviceRegisterRequest

        req = DeviceRegisterRequest(
            agent_version="1.0.0",
            os="macOS",
            device_id="device_123",
            user_key="user@example.com",
            username="Test User",
        )
        assert req.user_key == "user@example.com"
        assert req.username == "Test User"

    def test_strips_whitespace(self):
        """Test that whitespace is stripped from string fields."""
        from agent_api.handlers.devices_register import DeviceRegisterRequest

        req = DeviceRegisterRequest(
            agent_version="  1.0.0  ",
            os="  Windows  ",
            user_key="  user@example.com  ",
        )
        assert req.agent_version == "1.0.0"
        assert req.os == "Windows"
        assert req.user_key == "user@example.com"

    def test_invalid_empty_agent_version(self):
        """Test that empty agent_version is rejected."""
        from pydantic import ValidationError

        from agent_api.handlers.devices_register import DeviceRegisterRequest

        with pytest.raises(ValidationError):
            DeviceRegisterRequest(agent_version="", os="Windows")

    def test_invalid_empty_os(self):
        """Test that empty os is rejected."""
        from pydantic import ValidationError

        from agent_api.handlers.devices_register import DeviceRegisterRequest

        with pytest.raises(ValidationError):
            DeviceRegisterRequest(agent_version="1.0.0", os="")


class TestCreateOrGetUser:
    """Tests for _create_or_get_user helper."""

    def test_creates_new_user(self):
        """Test creating a new user."""
        from agent_api.handlers.devices_register import _create_or_get_user

        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = (123,)
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        user_id = _create_or_get_user(
            mock_cursor,
            tenant_id="tenant_001",
            user_key="user@example.com",
            username="Test User",
            now=now,
        )

        assert user_id == 123
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        assert "INSERT INTO users" in call_args[0][0]
        assert "ON CONFLICT (tenant_id, user_key)" in call_args[0][0]

    def test_updates_existing_user(self):
        """Test that existing user is updated on conflict."""
        from agent_api.handlers.devices_register import _create_or_get_user

        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = (456,)
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        user_id = _create_or_get_user(
            mock_cursor,
            tenant_id="tenant_001",
            user_key="existing@example.com",
            username="Updated Name",
            now=now,
        )

        assert user_id == 456
        call_args = mock_cursor.execute.call_args
        assert "DO UPDATE SET" in call_args[0][0]


class TestCreateDeviceUserLink:
    """Tests for _create_device_user_link helper."""

    def test_creates_enrolling_user_link(self):
        """Test creating a device-user link for enrolling user."""
        from agent_api.handlers.devices_register import _create_device_user_link

        mock_cursor = MagicMock()
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        _create_device_user_link(
            mock_cursor,
            device_id="d_abc123",
            user_id=123,
            tenant_id="tenant_001",
            is_enrolling_user=True,
            now=now,
        )

        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        assert "INSERT INTO device_users" in call_args[0][0]
        # Verify is_enrolling_user is True in params
        params = call_args[0][1]
        assert params[2] == "tenant_001"  # tenant_id
        assert params[3] is True  # is_enrolling_user

    def test_updates_existing_link(self):
        """Test that existing link is updated on conflict."""
        from agent_api.handlers.devices_register import _create_device_user_link

        mock_cursor = MagicMock()
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        _create_device_user_link(
            mock_cursor,
            device_id="d_abc123",
            user_id=123,
            tenant_id="tenant_001",
            is_enrolling_user=False,
            now=now,
        )

        call_args = mock_cursor.execute.call_args
        assert "ON CONFLICT (device_id, user_id)" in call_args[0][0]
        assert "DO UPDATE SET" in call_args[0][0]


class TestCreateDeviceEnrollmentRecord:
    """Tests for _create_device_enrollment_record helper."""

    def test_creates_success_record(self):
        """Test creating a successful enrollment record."""
        from agent_api.handlers.devices_register import _create_device_enrollment_record

        mock_cursor = MagicMock()
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        enrollment_id = _create_device_enrollment_record(
            mock_cursor,
            device_id="d_abc123",
            enrollment_token_id="et_xyz789",
            tenant_id="tenant_001",
            partner_id="partner_001",
            user_id=123,
            status="success",
            error_message=None,
            s3_error_log_key=None,
            now=now,
        )

        assert enrollment_id.startswith("de_")
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        assert "INSERT INTO device_enrollments" in call_args[0][0]
        params = call_args[0][1]
        assert params[5] == 123  # user_id
        assert params[6] == "success"  # status
        assert params[7] is None  # error_message
        assert params[8] is None  # s3_error_log_key

    def test_creates_error_record(self):
        """Test creating an error enrollment record."""
        from agent_api.handlers.devices_register import _create_device_enrollment_record

        mock_cursor = MagicMock()
        now = datetime(2024, 1, 15, tzinfo=timezone.utc)

        enrollment_id = _create_device_enrollment_record(
            mock_cursor,
            device_id="d_abc123",
            enrollment_token_id="et_xyz789",
            tenant_id="tenant_001",
            partner_id="partner_001",
            user_id=None,
            status="error",
            error_message="Database connection failed",
            s3_error_log_key="enrollment-errors/tenant_001/partner_001/d_abc123/20240115T120000Z.json",
            now=now,
        )

        assert enrollment_id.startswith("de_")
        params = mock_cursor.execute.call_args[0][1]
        assert params[5] is None  # user_id
        assert params[6] == "error"  # status
        assert params[7] == "Database connection failed"  # error_message
        assert "enrollment-errors" in params[8]  # s3_error_log_key


class TestUploadErrorLogToS3:
    """Tests for _upload_error_log_to_s3 helper."""

    @patch("agent_api.handlers.devices_register.get_s3_client")
    @patch("agent_api.handlers.devices_register.get_aws_config")
    def test_uploads_to_default_bucket(self, mock_get_config, mock_get_s3):
        """Test uploading error log to default bucket."""
        from agent_api.handlers.devices_register import _upload_error_log_to_s3

        mock_config = MagicMock()
        mock_config.usage_bucket = "usage-bucket"
        mock_config.enrollment_logs_bucket = None
        mock_get_config.return_value = mock_config

        mock_s3 = MagicMock()
        mock_get_s3.return_value = mock_s3

        timestamp = datetime(2024, 1, 15, 12, 30, 45, tzinfo=timezone.utc)

        s3_key = _upload_error_log_to_s3(
            tenant_id="tenant_001",
            partner_id="partner_001",
            device_id="d_abc123",
            error_message="Test error",
            error_details={"traceback": "..."},
            timestamp=timestamp,
        )

        assert s3_key is not None
        assert "enrollment-errors" in s3_key
        assert "tenant_001" in s3_key
        assert "d_abc123" in s3_key
        mock_s3.put_object.assert_called_once()
        call_kwargs = mock_s3.put_object.call_args[1]
        assert call_kwargs["Bucket"] == "usage-bucket"

    @patch("agent_api.handlers.devices_register.get_s3_client")
    @patch("agent_api.handlers.devices_register.get_aws_config")
    def test_uploads_to_custom_bucket(self, mock_get_config, mock_get_s3):
        """Test uploading error log to custom enrollment logs bucket."""
        from agent_api.handlers.devices_register import _upload_error_log_to_s3

        mock_config = MagicMock()
        mock_config.usage_bucket = "usage-bucket"
        mock_config.enrollment_logs_bucket = "enrollment-logs-bucket"
        mock_get_config.return_value = mock_config

        mock_s3 = MagicMock()
        mock_get_s3.return_value = mock_s3

        timestamp = datetime(2024, 1, 15, 12, 0, 0, tzinfo=timezone.utc)

        s3_key = _upload_error_log_to_s3(
            tenant_id="tenant_001",
            partner_id="partner_001",
            device_id="d_abc123",
            error_message="Test error",
            error_details={},
            timestamp=timestamp,
        )

        call_kwargs = mock_s3.put_object.call_args[1]
        assert call_kwargs["Bucket"] == "enrollment-logs-bucket"

    @patch("agent_api.handlers.devices_register.get_s3_client")
    @patch("agent_api.handlers.devices_register.get_aws_config")
    def test_returns_none_on_failure(self, mock_get_config, mock_get_s3):
        """Test that None is returned on S3 upload failure."""
        from agent_api.handlers.devices_register import _upload_error_log_to_s3

        mock_config = MagicMock()
        mock_config.usage_bucket = "usage-bucket"
        mock_config.enrollment_logs_bucket = None
        mock_get_config.return_value = mock_config

        mock_s3 = MagicMock()
        mock_s3.put_object.side_effect = Exception("S3 error")
        mock_get_s3.return_value = mock_s3

        timestamp = datetime(2024, 1, 15, 12, 0, 0, tzinfo=timezone.utc)

        s3_key = _upload_error_log_to_s3(
            tenant_id="tenant_001",
            partner_id="partner_001",
            device_id="d_abc123",
            error_message="Test error",
            error_details={},
            timestamp=timestamp,
        )

        assert s3_key is None


class TestDeviceRegistrationHandler:
    """Integration tests for the device registration handler."""

    @patch("agent_api.handlers.devices_register.get_connection")
    def test_missing_authorization_header(self, mock_get_conn):
        """Test that missing auth header returns 401."""
        from agent_api.handlers.devices_register import handler

        event = {
            "headers": {},
            "body": '{"agent_version": "1.0.0", "os": "Windows"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.UNAUTHORIZED
        assert "Missing Authorization header" in response["body"]

    @patch("agent_api.handlers.devices_register.get_connection")
    def test_invalid_json_body(self, mock_get_conn):
        """Test that invalid JSON returns 400."""
        from agent_api.handlers.devices_register import handler

        event = {
            "headers": {"Authorization": "Bearer test_token"},
            "body": "not valid json",
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.BAD_REQUEST
        assert "Invalid JSON body" in response["body"]

    @patch("agent_api.handlers.devices_register.get_connection")
    def test_missing_required_fields(self, mock_get_conn):
        """Test that missing required fields returns 400."""
        from agent_api.handlers.devices_register import handler

        event = {
            "headers": {"Authorization": "Bearer test_token"},
            "body": '{"os": "Windows"}',  # Missing agent_version
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.BAD_REQUEST

    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_invalid_enrollment_token(self, mock_get_conn, mock_resolve_token):
        """Test that invalid enrollment token returns appropriate error."""
        from agent_api.domain.auth import AuthError
        from agent_api.handlers.devices_register import handler

        mock_resolve_token.side_effect = AuthError(
            HTTPStatus.FORBIDDEN, "Invalid token"
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer invalid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.FORBIDDEN
        assert "Invalid token" in response["body"]

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_successful_registration_without_user(
        self, mock_get_conn, mock_resolve_token, mock_hash
    ):
        """Test successful device registration without user information."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=100,
            remaining_uses=50,
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = None  # No existing device
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows", "os_version": "11"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED
        body = json.loads(response["body"])
        assert "device_id" in body
        assert body["device_id"].startswith("d_")
        assert "device_token" in body
        assert body["device_token"].startswith("devtok_")

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_successful_registration_with_user(
        self, mock_get_conn, mock_resolve_token, mock_hash
    ):
        """Test successful device registration with user information."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=100,
            remaining_uses=50,
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        # No device_id in request, so no existing device lookup.
        # The only fetchone is for user creation which returns user_id.
        mock_cursor.fetchone.return_value = (123,)
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows", "user_key": "user@example.com", "username": "Test User"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED

        # Verify user creation was called
        execute_calls = mock_cursor.execute.call_args_list
        user_insert_calls = [c for c in execute_calls if "INSERT INTO users" in str(c)]
        assert len(user_insert_calls) >= 1

        # Verify device_users link was created
        device_users_calls = [
            c for c in execute_calls if "INSERT INTO device_users" in str(c)
        ]
        assert len(device_users_calls) >= 1

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_existing_device_reuse(self, mock_get_conn, mock_resolve_token, mock_hash):
        """Test that existing device is reused when client_device_id matches."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=100,
            remaining_uses=50,
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        # Return existing device
        mock_cursor.fetchone.return_value = ("d_existing123", "active")
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows", "device_id": "client_device_123"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED
        body = json.loads(response["body"])
        assert body["device_id"] == "d_existing123"

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_error_device_transitions_to_active(
        self, mock_get_conn, mock_resolve_token, mock_hash
    ):
        """Test that a device with 'error' status transitions to 'active' on re-enrollment."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=100,
            remaining_uses=50,
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        # Return existing device with 'error' status
        mock_cursor.fetchone.return_value = ("d_error_device", "error")
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows", "device_id": "client_device_123"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED
        body = json.loads(response["body"])
        assert body["device_id"] == "d_error_device"

        # Verify the device upsert sets status to 'active'
        execute_calls = mock_cursor.execute.call_args_list
        device_insert_calls = [
            c for c in execute_calls if "INSERT INTO devices" in str(c)
        ]
        assert len(device_insert_calls) >= 1
        # The SQL should set status = 'active' in both INSERT and UPDATE
        device_sql = str(device_insert_calls[0])
        assert "'active'" in device_sql

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_enrollment_token_remaining_uses_decremented(
        self, mock_get_conn, mock_resolve_token, mock_hash
    ):
        """Test that enrollment token remaining uses is decremented."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=10,
            remaining_uses=5,  # Has limited uses
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = None
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED

        # Verify enrollment token update was called
        execute_calls = mock_cursor.execute.call_args_list
        update_token_calls = [
            c
            for c in execute_calls
            if "UPDATE enrollment_tokens" in str(c) and "remaining_uses" in str(c)
        ]
        assert len(update_token_calls) >= 1

    @patch("agent_api.handlers.devices_register.hash_token")
    @patch("agent_api.handlers.devices_register.resolve_enrollment_token")
    @patch("agent_api.handlers.devices_register.get_connection")
    def test_device_enrollment_record_created(
        self, mock_get_conn, mock_resolve_token, mock_hash
    ):
        """Test that device enrollment record is created on success."""
        from agent_api.domain.auth import EnrollmentTokenRecord
        from agent_api.handlers.devices_register import handler

        mock_hash.return_value = "hashed_token"

        mock_resolve_token.return_value = EnrollmentTokenRecord(
            enrollment_id="et_abc123",
            tenant_id="tenant_001",
            partner_id="partner_001",
            site_id="site_001",
            max_uses=None,
            remaining_uses=None,
            expires_at_utc=None,
            status="active",
        )

        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = None
        mock_conn.__enter__ = MagicMock(return_value=mock_conn)
        mock_conn.__exit__ = MagicMock(return_value=False)
        mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
        mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
        mock_get_conn.return_value = mock_conn

        event = {
            "headers": {"Authorization": "Bearer valid_token"},
            "body": '{"agent_version": "1.0.0", "os": "Windows"}',
        }

        response = handler(event, None)

        assert response["statusCode"] == HTTPStatus.CREATED

        # Verify device_enrollments record was created
        execute_calls = mock_cursor.execute.call_args_list
        enrollment_calls = [
            c for c in execute_calls if "INSERT INTO device_enrollments" in str(c)
        ]
        assert len(enrollment_calls) >= 1
