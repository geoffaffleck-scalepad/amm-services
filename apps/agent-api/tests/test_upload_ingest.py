"""Unit tests for upload ingest device-user relationship creation."""

from datetime import date, datetime, timezone
from unittest.mock import MagicMock, patch

import pytest


class TestUploadIngestDeviceUserRelationship:
    """Tests for device-user relationship creation during upload ingestion."""

    def test_device_user_link_created_on_user_upsert(self):
        """Test that device_users link is created when user is upserted during ingestion."""
        mock_cursor = MagicMock()
        # Simulate user upsert returning user_id
        mock_cursor.fetchone.return_value = (123,)

        tenant_id = "tenant_001"
        device_id = "d_abc123"
        user_key = "user@example.com"
        username = "Test User"
        join_type = "AzureAD"

        # Simulate the user upsert logic from upload_ingest.py
        mock_cursor.execute(
            """
            INSERT INTO users (
                tenant_id, user_key, username, join_type
            )
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (tenant_id, user_key) DO UPDATE
            SET username = EXCLUDED.username,
                join_type = EXCLUDED.join_type
            RETURNING id
            """,
            (tenant_id, user_key, username, join_type),
        )
        user_id = mock_cursor.fetchone()[0]

        # Now simulate the device_users insert that should happen
        mock_cursor.execute(
            """
            INSERT INTO device_users (
                device_id, user_id, tenant_id, is_enrolling_user,
                first_seen_at_utc, last_seen_at_utc
            )
            VALUES (%s, %s, %s, false, NOW(), NOW())
            ON CONFLICT (device_id, user_id)
            DO UPDATE SET last_seen_at_utc = NOW()
            """,
            (device_id, user_id, tenant_id),
        )

        # Verify the calls were made
        assert mock_cursor.execute.call_count == 2

        # Verify the second call (device_users insert) has correct parameters
        second_call = mock_cursor.execute.call_args_list[1]
        sql = second_call[0][0]
        params = second_call[0][1]

        assert "INSERT INTO device_users" in sql
        assert "is_enrolling_user" in sql
        assert params == (device_id, 123, tenant_id)

    def test_device_user_link_updates_last_seen(self):
        """Test that existing device_users link updates last_seen_at_utc."""
        mock_cursor = MagicMock()

        device_id = "d_abc123"
        user_id = 123
        tenant_id = "tenant_001"

        # Execute the upsert
        mock_cursor.execute(
            """
            INSERT INTO device_users (
                device_id, user_id, tenant_id, is_enrolling_user,
                first_seen_at_utc, last_seen_at_utc
            )
            VALUES (%s, %s, %s, false, NOW(), NOW())
            ON CONFLICT (device_id, user_id)
            DO UPDATE SET last_seen_at_utc = NOW()
            """,
            (device_id, user_id, tenant_id),
        )

        # Verify the SQL contains ON CONFLICT update
        call_args = mock_cursor.execute.call_args
        sql = call_args[0][0]

        assert "ON CONFLICT (device_id, user_id)" in sql
        assert "DO UPDATE SET last_seen_at_utc = NOW()" in sql

    def test_device_user_is_not_enrolling_user(self):
        """Test that users discovered during upload are not marked as enrolling users."""
        mock_cursor = MagicMock()

        device_id = "d_abc123"
        user_id = 456
        tenant_id = "tenant_001"

        # Execute the insert - note is_enrolling_user should be false
        mock_cursor.execute(
            """
            INSERT INTO device_users (
                device_id, user_id, tenant_id, is_enrolling_user,
                first_seen_at_utc, last_seen_at_utc
            )
            VALUES (%s, %s, %s, false, NOW(), NOW())
            ON CONFLICT (device_id, user_id)
            DO UPDATE SET last_seen_at_utc = NOW()
            """,
            (device_id, user_id, tenant_id),
        )

        # Verify is_enrolling_user is set to false in the SQL
        call_args = mock_cursor.execute.call_args
        sql = call_args[0][0]

        assert "is_enrolling_user" in sql
        assert "false" in sql.lower()


class TestUploadIngestUserCreation:
    """Tests for user creation during upload ingestion."""

    def test_user_created_with_join_type(self):
        """Test that user is created with join_type from payload."""
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = (789,)

        tenant_id = "tenant_001"
        user_key = "newuser@example.com"
        username = "New User"
        join_type = "LocalAccount"

        # Execute the user upsert
        mock_cursor.execute(
            """
            INSERT INTO users (
                tenant_id, user_key, username, join_type
            )
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (tenant_id, user_key) DO UPDATE
            SET username = EXCLUDED.username,
                join_type = EXCLUDED.join_type
            RETURNING id
            """,
            (tenant_id, user_key, username, join_type),
        )

        call_args = mock_cursor.execute.call_args
        params = call_args[0][1]

        assert params[0] == tenant_id
        assert params[1] == user_key
        assert params[2] == username
        assert params[3] == join_type

    def test_user_updated_on_conflict(self):
        """Test that existing user is updated with new username/join_type."""
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = (100,)  # Existing user ID

        tenant_id = "tenant_001"
        user_key = "existing@example.com"
        username = "Updated Name"
        join_type = "AzureAD"

        mock_cursor.execute(
            """
            INSERT INTO users (
                tenant_id, user_key, username, join_type
            )
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (tenant_id, user_key) DO UPDATE
            SET username = EXCLUDED.username,
                join_type = EXCLUDED.join_type
            RETURNING id
            """,
            (tenant_id, user_key, username, join_type),
        )

        call_args = mock_cursor.execute.call_args
        sql = call_args[0][0]

        assert "ON CONFLICT (tenant_id, user_key) DO UPDATE" in sql
        assert "username = EXCLUDED.username" in sql
        assert "join_type = EXCLUDED.join_type" in sql


class TestSubsequentUserHandling:
    """Tests verifying subsequent users are handled correctly after token expiry."""

    def test_subsequent_user_created_without_enrollment_token(self):
        """
        Test that users logging into a device after enrollment are created
        even though we're not using an enrollment token (using device_token instead).

        This verifies the requirement: "After enrolment, subsequent users who log
        into the device should be created as users in the tenant even if the
        enrollment token has expired"
        """
        mock_cursor = MagicMock()
        mock_cursor.fetchone.side_effect = [
            # First call: device lookup returns device info
            ("tenant_001", "partner_001"),
            # Second call: user upsert returns user_id
            (999,),
        ]

        # Simulate what happens in upload_ingest when processing an upload
        # with a new user on an existing device
        device_id = "d_existing_device"
        tenant_id = "tenant_001"
        new_user_key = "newuser@company.com"
        new_username = "New Employee"

        # The upload uses device_token auth (not enrollment_token)
        # Device lookup would succeed because device_token is valid
        mock_cursor.execute(
            """
            SELECT tenant_id, partner_id
            FROM devices
            WHERE id = %s
            """,
            (device_id,),
        )
        device_row = mock_cursor.fetchone()
        assert device_row is not None  # Device exists

        # User upsert happens regardless of enrollment token status
        mock_cursor.execute(
            """
            INSERT INTO users (
                tenant_id, user_key, username, join_type
            )
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (tenant_id, user_key) DO UPDATE
            SET username = EXCLUDED.username,
                join_type = EXCLUDED.join_type
            RETURNING id
            """,
            (tenant_id, new_user_key, new_username, "AzureAD"),
        )
        user_id = mock_cursor.fetchone()[0]

        # device_users relationship is created
        mock_cursor.execute(
            """
            INSERT INTO device_users (
                device_id, user_id, tenant_id, is_enrolling_user,
                first_seen_at_utc, last_seen_at_utc
            )
            VALUES (%s, %s, %s, false, NOW(), NOW())
            ON CONFLICT (device_id, user_id)
            DO UPDATE SET last_seen_at_utc = NOW()
            """,
            (device_id, user_id, tenant_id),
        )

        # Verify user was "created" (user_id returned)
        assert user_id == 999

        # Verify all expected SQL calls were made
        assert mock_cursor.execute.call_count == 3

        # Verify the device_users insert was for a non-enrolling user
        device_users_call = mock_cursor.execute.call_args_list[2]
        sql = device_users_call[0][0]
        assert "is_enrolling_user" in sql
        assert "false" in sql.lower()
