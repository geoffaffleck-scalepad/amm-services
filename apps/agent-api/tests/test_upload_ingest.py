"""Tests for the upload_ingest module."""

from datetime import date, datetime, timezone
from unittest.mock import MagicMock, call, patch

import pytest
from psycopg2.extras import Json

from agent_api.ecs import upload_ingest
from agent_api.ecs.upload_ingest import (
    _ingest_device_information,
    _ingest_device_settings_daily,
    _ingest_installed_software_events,
    _ingest_user_settings_daily,
    _parse_date,
    _parse_datetime,
    _to_jsonb,
)


class TestParseDatetime:
    """Tests for _parse_datetime()."""

    def test_none_returns_none(self):
        assert _parse_datetime(None) is None

    def test_empty_string_returns_none(self):
        assert _parse_datetime("") is None
        assert _parse_datetime("   ") is None

    def test_non_string_non_datetime_returns_none(self):
        assert _parse_datetime(123) is None
        assert _parse_datetime([]) is None
        assert _parse_datetime({}) is None

    def test_datetime_object_returned_as_is(self):
        dt = datetime(2026, 1, 16, 12, 0, 0, tzinfo=timezone.utc)
        assert _parse_datetime(dt) == dt

    def test_rfc3339_with_z_suffix(self):
        result = _parse_datetime("2026-01-16T12:00:00Z")
        assert result == datetime(2026, 1, 16, 12, 0, 0, tzinfo=timezone.utc)

    def test_rfc3339_with_offset(self):
        result = _parse_datetime("2026-01-16T12:00:00+00:00")
        assert result == datetime(2026, 1, 16, 12, 0, 0, tzinfo=timezone.utc)

    def test_rfc3339_with_nanoseconds(self):
        # Python truncates to microseconds
        result = _parse_datetime("2026-01-16T12:00:00.123456789Z")
        assert result is not None
        assert result.year == 2026
        assert result.month == 1
        assert result.day == 16

    def test_invalid_format_returns_none(self):
        assert _parse_datetime("not-a-date") is None
        assert _parse_datetime("2026/01/16") is None


class TestParseDate:
    """Tests for _parse_date()."""

    def test_none_returns_none(self):
        assert _parse_date(None) is None

    def test_empty_string_returns_none(self):
        assert _parse_date("") is None
        assert _parse_date("   ") is None

    def test_non_string_non_date_returns_none(self):
        assert _parse_date(123) is None
        assert _parse_date([]) is None

    def test_date_object_returned_as_is(self):
        d = date(2026, 1, 16)
        assert _parse_date(d) == d

    def test_datetime_object_returns_none(self):
        # datetime is a subclass of date, but we want pure dates
        dt = datetime(2026, 1, 16, 12, 0, 0)
        assert _parse_date(dt) is None

    def test_iso_format_string(self):
        result = _parse_date("2026-01-16")
        assert result == date(2026, 1, 16)

    def test_invalid_format_returns_none(self):
        assert _parse_date("not-a-date") is None
        assert _parse_date("01/16/2026") is None


class TestToJsonb:
    """Tests for _to_jsonb()."""

    def test_none_returns_none(self):
        assert _to_jsonb(None) is None

    def test_dict_wrapped_in_json(self):
        result = _to_jsonb({"key": "value"})
        assert isinstance(result, Json)

    def test_list_wrapped_in_json(self):
        result = _to_jsonb([1, 2, 3])
        assert isinstance(result, Json)


class TestIngestDeviceInformation:
    """Tests for _ingest_device_information()."""

    @pytest.fixture
    def mock_cursor(self):
        return MagicMock()

    @pytest.fixture
    def base_payload(self):
        return {
            "device_information": {
                "updated_at_utc": "2026-01-16T12:00:00Z",
                "hostname": "test-host",
                "os_family": "darwin",
                "os_version": "14.0",
                "os_build": "23A344",
                "architecture": "arm64",
                "manufacturer": "Apple",
                "model": "MacBookPro18,1",
                "cpu_model": "Apple M1 Pro",
                "cpu_logical_cores": 10,
                "ram_total_mb": 16384,
            }
        }

    def test_skips_when_no_device_information(self, mock_cursor):
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_when_device_information_not_dict(self, mock_cursor):
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"device_information": "not a dict"},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_when_missing_updated_at_utc(self, mock_cursor):
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"device_information": {"hostname": "test"}},
        )
        mock_cursor.execute.assert_not_called()

    def test_inserts_device_information(self, mock_cursor, base_payload):
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=base_payload,
        )
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        sql = call_args[0][0]
        params = call_args[0][1]

        assert "INSERT INTO device_information" in sql
        assert params[0] == "device_1"  # device_id
        assert params[1] == "tenant_1"  # tenant_id
        assert params[2] == "partner_1"  # partner_id
        assert params[3] == "test-host"  # hostname

    def test_handles_new_posture_fields(self, mock_cursor):
        payload = {
            "device_information": {
                "updated_at_utc": "2026-01-16T12:00:00Z",
                "hostname": "test-host",
                "usb_devices": [{"vendor": "SanDisk", "model": "Cruzer"}],
                "unsigned_apps": [{"name": "SuspiciousApp", "reason": "unsigned"}],
                "exposed_ports": [{"port": 3306, "protocol": "tcp"}],
            }
        }
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        params = call_args[0][1]

        # Check that JSONB fields are wrapped
        # usb_devices is at index 14, unsigned_apps at 15, exposed_ports at 16
        assert isinstance(params[14], Json)  # usb_devices
        assert isinstance(params[15], Json)  # unsigned_apps
        assert isinstance(params[16], Json)  # exposed_ports

    def test_handles_ram_total_bytes_fallback(self, mock_cursor):
        payload = {
            "device_information": {
                "updated_at_utc": "2026-01-16T12:00:00Z",
                "ram_total_bytes": 17179869184,  # 16GB in bytes
            }
        }
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        params = call_args[0][1]

        # ram_total_mb is at index 12
        assert params[12] == 16384  # Converted from bytes to MB

    def test_handles_alternate_field_names(self, mock_cursor):
        payload = {
            "device_information": {
                "updated_at_utc": "2026-01-16T12:00:00Z",
                "host_name": "alt-hostname",  # alternate for hostname
                "os": "darwin",  # alternate for os_family
                "arch": "arm64",  # alternate for architecture
                "os_build_version": "23A344",  # alternate for os_build
            }
        }
        _ingest_device_information(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_cursor.execute.assert_called_once()
        call_args = mock_cursor.execute.call_args
        params = call_args[0][1]

        assert params[3] == "alt-hostname"  # hostname
        assert params[4] == "darwin"  # os_family
        assert params[7] == "arm64"  # architecture


class TestIngestDeviceSettingsDaily:
    """Tests for _ingest_device_settings_daily()."""

    @pytest.fixture
    def mock_cursor(self):
        return MagicMock()

    def test_skips_when_no_device_settings(self, mock_cursor):
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_when_device_settings_empty(self, mock_cursor):
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"device_settings": []},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_snapshots_without_day_local(self, mock_cursor):
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"device_settings": [{"disk_encryption": True}]},
        )
        mock_cursor.execute.assert_not_called()

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_inserts_device_settings(self, mock_execute_values, mock_cursor):
        payload = {
            "device_settings": [
                {
                    "day_local": "2026-01-16",
                    "disk_encryption": "enabled",
                    "firewall": "enabled",
                    "screen_lock": "enabled",
                    "screen_lock_timeout_seconds": 300,
                }
            ]
        }
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        sql = call_args[0][1]
        rows = call_args[0][2]

        assert "INSERT INTO device_settings_daily" in sql
        assert len(rows) == 1
        assert rows[0][0] == "tenant_1"
        assert rows[0][3] == date(2026, 1, 16)  # day_local

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_handles_new_posture_fields(self, mock_execute_values, mock_cursor):
        payload = {
            "device_settings": [
                {
                    "day_local": "2026-01-16",
                    "wsc_antivirus": "Good",
                    "wsc_firewall": "Good",
                    "weak_protocols": [{"protocol": "SMBv1", "enabled": True}],
                    "os_install_date": "2024-06-15T10:00:00Z",
                    "sharing_settings": {"file_sharing_enabled": True},
                    "internet_settings": {"dns_servers": ["8.8.8.8"]},
                    "boot_info": {"uptime_seconds": 86400},
                    "login_history": {"recent_logins": []},
                    "system_integrity": {"sip_enabled": True},
                    "authentication": {"mdm_enrolled": True},
                }
            ]
        }
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        rows = call_args[0][2]

        # Verify new fields are present in the row
        row = rows[0]
        assert row[18] == "Good"  # wsc_antivirus
        assert row[19] is None  # wsc_auto_update (not provided)
        assert row[20] == "Good"  # wsc_firewall
        assert isinstance(row[24], Json)  # weak_protocols
        assert row[25] == "2024-06-15T10:00:00Z"  # os_install_date

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_handles_collected_at_utc_alias(self, mock_execute_values, mock_cursor):
        payload = {
            "device_settings": [
                {
                    "day_local": "2026-01-16",
                    "collected_at_utc": "2026-01-16T12:00:00Z",
                }
            ]
        }
        _ingest_device_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        rows = call_args[0][2]

        # observed_at_utc should be parsed from collected_at_utc
        assert rows[0][15] is not None  # observed_at_utc


class TestIngestUserSettingsDaily:
    """Tests for _ingest_user_settings_daily()."""

    @pytest.fixture
    def mock_cursor(self):
        return MagicMock()

    def test_skips_when_no_user_settings(self, mock_cursor):
        _ingest_user_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_snapshots_without_user_key(self, mock_cursor):
        _ingest_user_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"user_settings": [{"day_local": "2026-01-16"}]},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_snapshots_without_day_local(self, mock_cursor):
        _ingest_user_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={"user_settings": [{"user_key": "501"}]},
        )
        mock_cursor.execute.assert_not_called()

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_inserts_user_settings(self, mock_execute_values, mock_cursor):
        payload = {
            "user_settings": [
                {
                    "user_key": "501",
                    "day_local": "2026-01-16",
                    "is_local_admin": "yes",
                    "screen_lock": "enabled",
                }
            ]
        }
        _ingest_user_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        sql = call_args[0][1]
        rows = call_args[0][2]

        assert "INSERT INTO user_settings_daily" in sql
        assert len(rows) == 1
        assert rows[0][3] == "501"  # user_key
        assert rows[0][4] == date(2026, 1, 16)  # day_local

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_handles_new_posture_fields(self, mock_execute_values, mock_cursor):
        payload = {
            "user_settings": [
                {
                    "user_key": "501",
                    "day_local": "2026-01-16",
                    "username": "jsmith",
                    "last_failed_login_at": "2026-01-15T10:00:00Z",
                    "failed_login_count_since_success": 3,
                }
            ]
        }
        _ingest_user_settings_daily(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        rows = call_args[0][2]

        row = rows[0]
        assert row[13] == "jsmith"  # username
        assert row[14] == "2026-01-15T10:00:00Z"  # last_failed_login_at
        assert row[15] == 3  # failed_login_count_since_success


class TestIngestInstalledSoftwareEvents:
    """Tests for _ingest_installed_software_events()."""

    @pytest.fixture
    def mock_cursor(self):
        return MagicMock()

    def test_skips_when_no_installed_software(self, mock_cursor):
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={},
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_events_without_id(self, mock_cursor):
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={
                "installed_software": [
                    {
                        "source": "system",
                        "app_key": "com.example.app",
                        "observed_at_utc": "2026-01-16T12:00:00Z",
                    }
                ]
            },
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_events_without_observed_at_utc(self, mock_cursor):
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={
                "installed_software": [
                    {
                        "id": "550e8400-e29b-41d4-a716-446655440000",
                        "source": "system",
                        "app_key": "com.example.app",
                    }
                ]
            },
        )
        mock_cursor.execute.assert_not_called()

    def test_skips_events_without_source_or_app_key(self, mock_cursor):
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload={
                "installed_software": [
                    {
                        "id": "550e8400-e29b-41d4-a716-446655440000",
                        "observed_at_utc": "2026-01-16T12:00:00Z",
                    }
                ]
            },
        )
        mock_cursor.execute.assert_not_called()

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_inserts_installed_software_events(self, mock_execute_values, mock_cursor):
        payload = {
            "installed_software": [
                {
                    "id": "550e8400-e29b-41d4-a716-446655440000",
                    "source": "system",
                    "app_key": "com.example.app",
                    "app_name": "Example App",
                    "app_version": "1.0.0",
                    "publisher": "Example Inc",
                    "observed_at_utc": "2026-01-16T12:00:00Z",
                }
            ]
        }
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_called_once()
        call_args = mock_execute_values.call_args
        sql = call_args[0][1]
        rows = call_args[0][2]

        assert "INSERT INTO installed_software_events" in sql
        assert len(rows) == 1
        assert rows[0][0] == "550e8400-e29b-41d4-a716-446655440000"  # id
        assert rows[0][5] == "system"  # source
        assert rows[0][6] == "com.example.app"  # app_key

    @patch("agent_api.ecs.upload_ingest.execute_values")
    def test_skips_invalid_uuid(self, mock_execute_values, mock_cursor):
        payload = {
            "installed_software": [
                {
                    "id": "not-a-valid-uuid",
                    "source": "system",
                    "app_key": "com.example.app",
                    "observed_at_utc": "2026-01-16T12:00:00Z",
                }
            ]
        }
        _ingest_installed_software_events(
            mock_cursor,
            tenant_id="tenant_1",
            partner_id="partner_1",
            device_id="device_1",
            ingest_date=date(2026, 1, 16),
            source_upload_id="upload_1",
            payload=payload,
        )
        mock_execute_values.assert_not_called()
