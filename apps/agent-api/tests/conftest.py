"""Pytest configuration and shared fixtures."""

import os
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest


@pytest.fixture(autouse=True)
def mock_env_vars(monkeypatch):
    """Set required environment variables for tests."""
    monkeypatch.setenv("DB_HOST", "localhost")
    monkeypatch.setenv("DB_PORT", "5432")
    monkeypatch.setenv("DB_NAME", "test_db")
    monkeypatch.setenv("DB_USER", "test_user")
    monkeypatch.setenv("DB_PASSWORD", "test_password")
    monkeypatch.setenv("AWS_REGION", "us-east-2")
    monkeypatch.setenv("USAGE_BUCKET", "test-bucket")
    monkeypatch.setenv("USAGE_QUEUE_URL", "http://localhost:4566/queue/test")


@pytest.fixture
def mock_db_connection():
    """Mock database connection context manager."""
    mock_conn = MagicMock()
    mock_cursor = MagicMock()
    mock_conn.cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_conn.cursor.return_value.__exit__ = MagicMock(return_value=False)
    mock_conn.__enter__ = MagicMock(return_value=mock_conn)
    mock_conn.__exit__ = MagicMock(return_value=False)

    return mock_conn, mock_cursor


@pytest.fixture
def mock_s3_client():
    """Mock S3 client."""
    return MagicMock()


@pytest.fixture
def fixed_datetime():
    """Fixed datetime for deterministic tests."""
    return datetime(2024, 1, 15, 12, 0, 0, tzinfo=timezone.utc)


@pytest.fixture
def sample_enrollment_token_record():
    """Sample enrollment token data."""
    from agent_api.domain.auth import EnrollmentTokenRecord

    return EnrollmentTokenRecord(
        enrollment_id="et_abc123",
        tenant_id="tenant_001",
        partner_id="partner_001",
        site_id="site_001",
        max_uses=100,
        remaining_uses=50,
        expires_at_utc=datetime(2025, 1, 1, tzinfo=timezone.utc),
        status="active",
    )


@pytest.fixture
def sample_lambda_event():
    """Sample Lambda event for device registration."""
    return {
        "headers": {
            "Authorization": "Bearer enroll_test_token_123",
            "Content-Type": "application/json",
        },
        "body": '{"agent_version": "1.0.0", "os": "Windows", "os_version": "11", "device_id": "client_device_123"}',
        "isBase64Encoded": False,
    }


@pytest.fixture
def sample_lambda_event_with_user():
    """Sample Lambda event with user information."""
    return {
        "headers": {
            "Authorization": "Bearer enroll_test_token_123",
            "Content-Type": "application/json",
        },
        "body": '{"agent_version": "1.0.0", "os": "Windows", "os_version": "11", "device_id": "client_device_123", "user_key": "user@example.com", "username": "Test User"}',
        "isBase64Encoded": False,
    }
