import gzip
import io
import json
import logging
import os
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Set

from psycopg2.extras import Json, execute_values

from ..aws_clients import get_aws_config, get_s3_client
from ..db import get_connection
from ..logging_config import configure_logging

configure_logging()
logger = logging.getLogger(__name__)


def _yesterday_utc() -> date:
    return (datetime.now(timezone.utc) - timedelta(days=1)).date()


def _iter_s3_objects_for_date(s3_client, bucket: str, ingest_date: date):
    prefix = f"ingest_date={ingest_date.isoformat()}/"
    paginator = s3_client.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
        for obj in page.get("Contents", []):
            yield obj["Key"]


def _read_gzipped_json(s3_client, bucket: str, key: str) -> Dict:
    obj = s3_client.get_object(Bucket=bucket, Key=key)
    data = obj["Body"].read()
    with gzip.GzipFile(fileobj=io.BytesIO(data), mode="rb") as gz:
        text = gz.read().decode("utf-8")
    return json.loads(text)


def _parse_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    # Agents typically send RFC3339 timestamps (often with a trailing 'Z').
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(s)
    except ValueError:
        return None


def _parse_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def _to_jsonb(value: Any) -> Json | None:
    if value is None:
        return None
    # psycopg2 needs explicit adaptation for JSONB columns.
    return Json(value)


def _ingest_device_information(
    cur,
    *,
    tenant_id: str,
    partner_id: str,
    device_id: str,
    ingest_date: date,
    source_upload_id: str | None,
    payload: Dict[str, Any],
) -> None:
    info = payload.get("device_information")
    if not isinstance(info, dict):
        return

    updated_at_utc = _parse_datetime(info.get("updated_at_utc"))
    if updated_at_utc is None:
        logger.info(
            "Skipping device_information for device_id=%s upload_id=%s: missing updated_at_utc",
            device_id,
            source_upload_id,
        )
        return

    hostname = info.get("hostname") or info.get("host_name")
    os_family = info.get("os_family") or info.get("os") or info.get("os_name")
    os_version = info.get("os_version")
    os_build = info.get("os_build") or info.get("os_build_version")
    architecture = info.get("architecture") or info.get("arch")
    manufacturer = info.get("manufacturer")
    model = info.get("model")
    cpu_model = info.get("cpu_model")
    cpu_logical_cores = info.get("cpu_logical_cores")

    # Agents send RAM in MB (ram_total_mb). Older payloads may still send bytes.
    ram_total_mb: int | None = None
    raw_ram_mb = info.get("ram_total_mb")
    if raw_ram_mb is not None:
        try:
            ram_total_mb = int(raw_ram_mb)
        except (TypeError, ValueError):
            ram_total_mb = None
    else:
        raw_ram_bytes = info.get("ram_total_bytes")
        if raw_ram_bytes is not None:
            try:
                ram_total_mb = int(int(raw_ram_bytes) // (1024 * 1024))
            except (TypeError, ValueError):
                ram_total_mb = None

    details = info.get("details")

    usb_devices = info.get("usb_devices")
    unsigned_apps = info.get("unsigned_apps")
    exposed_ports = info.get("exposed_ports")

    cur.execute(
        """
        INSERT INTO device_information (
            device_id, tenant_id, partner_id,
            hostname, os_family, os_version, os_build, architecture,
            manufacturer, model, cpu_model, cpu_logical_cores, ram_total_mb,
            details,
            usb_devices, unsigned_apps, exposed_ports,
            updated_at_utc, ingest_date, source_upload_id
        )
        VALUES (
            %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s,
            %s, %s, %s,
            %s, %s, %s
        )
        ON CONFLICT (device_id) DO UPDATE
        SET tenant_id = EXCLUDED.tenant_id,
            partner_id = EXCLUDED.partner_id,
            hostname = EXCLUDED.hostname,
            os_family = EXCLUDED.os_family,
            os_version = EXCLUDED.os_version,
            os_build = EXCLUDED.os_build,
            architecture = EXCLUDED.architecture,
            manufacturer = EXCLUDED.manufacturer,
            model = EXCLUDED.model,
            cpu_model = EXCLUDED.cpu_model,
            cpu_logical_cores = EXCLUDED.cpu_logical_cores,
            ram_total_mb = EXCLUDED.ram_total_mb,
            details = EXCLUDED.details,
            usb_devices = EXCLUDED.usb_devices,
            unsigned_apps = EXCLUDED.unsigned_apps,
            exposed_ports = EXCLUDED.exposed_ports,
            updated_at_utc = EXCLUDED.updated_at_utc,
            ingest_date = EXCLUDED.ingest_date,
            source_upload_id = EXCLUDED.source_upload_id
        WHERE
          EXCLUDED.updated_at_utc > device_information.updated_at_utc
          OR (
            EXCLUDED.updated_at_utc = device_information.updated_at_utc
            AND device_information.ram_total_mb IS NULL
            AND EXCLUDED.ram_total_mb IS NOT NULL
          )
        """,
        (
            device_id,
            tenant_id,
            partner_id,
            hostname,
            os_family,
            os_version,
            os_build,
            architecture,
            manufacturer,
            model,
            cpu_model,
            cpu_logical_cores,
            ram_total_mb,
            _to_jsonb(details),
            _to_jsonb(usb_devices),
            _to_jsonb(unsigned_apps),
            _to_jsonb(exposed_ports),
            updated_at_utc,
            ingest_date,
            source_upload_id,
        ),
    )


def _ingest_device_settings_daily(
    cur,
    *,
    tenant_id: str,
    partner_id: str,
    device_id: str,
    ingest_date: date,
    source_upload_id: str | None,
    payload: Dict[str, Any],
) -> None:
    snapshots = payload.get("device_settings") or []
    if not isinstance(snapshots, list) or not snapshots:
        return

    rows: List[tuple] = []
    for snap in snapshots:
        if not isinstance(snap, dict):
            continue
        day_local = _parse_date(snap.get("day_local"))
        if day_local is None:
            continue
        rows.append(
            (
                tenant_id,
                partner_id,
                device_id,
                day_local,
                snap.get("disk_encryption"),
                snap.get("firewall"),
                snap.get("firewall_block_all_incoming"),
                snap.get("auto_updates"),
                snap.get("uac_enabled"),
                snap.get("remote_desktop_enabled"),
                snap.get("screen_lock"),
                snap.get("screen_lock_timeout_seconds"),
                snap.get("secure_boot"),
                snap.get("tpm_present"),
                _to_jsonb(snap.get("evidence")),
                _parse_datetime(
                    snap.get("observed_at_utc") or snap.get("collected_at_utc")
                ),
                ingest_date,
                source_upload_id,
                snap.get("wsc_antivirus"),
                snap.get("wsc_auto_update"),
                snap.get("wsc_firewall"),
                snap.get("wsc_internet_settings"),
                snap.get("wsc_uac"),
                snap.get("wsc_service"),
                _to_jsonb(snap.get("weak_protocols")),
                snap.get("os_install_date"),
                snap.get("last_patch_date"),
                snap.get("hardware_manufacture_date"),
                _to_jsonb(snap.get("sharing_settings")),
                _to_jsonb(snap.get("internet_settings")),
                _to_jsonb(snap.get("boot_info")),
                _to_jsonb(snap.get("login_history")),
                _to_jsonb(snap.get("system_integrity")),
                _to_jsonb(snap.get("authentication")),
            )
        )

    if not rows:
        return

    execute_values(
        cur,
        """
        INSERT INTO device_settings_daily (
            tenant_id, partner_id, device_id, day_local,
            disk_encryption, firewall, firewall_block_all_incoming, auto_updates,
            uac_enabled, remote_desktop_enabled, screen_lock, screen_lock_timeout_seconds,
            secure_boot, tpm_present,
            evidence, observed_at_utc,
            ingest_date, source_upload_id,
            wsc_antivirus, wsc_auto_update, wsc_firewall, wsc_internet_settings, wsc_uac, wsc_service,
            weak_protocols,
            os_install_date, last_patch_date, hardware_manufacture_date,
            sharing_settings, internet_settings, boot_info, login_history,
            system_integrity, authentication
        )
        VALUES %s
        ON CONFLICT (device_id, day_local) DO UPDATE
        SET tenant_id = EXCLUDED.tenant_id,
            partner_id = EXCLUDED.partner_id,
            disk_encryption = EXCLUDED.disk_encryption,
            firewall = EXCLUDED.firewall,
            firewall_block_all_incoming = EXCLUDED.firewall_block_all_incoming,
            auto_updates = EXCLUDED.auto_updates,
            uac_enabled = EXCLUDED.uac_enabled,
            remote_desktop_enabled = EXCLUDED.remote_desktop_enabled,
            screen_lock = EXCLUDED.screen_lock,
            screen_lock_timeout_seconds = EXCLUDED.screen_lock_timeout_seconds,
            secure_boot = EXCLUDED.secure_boot,
            tpm_present = EXCLUDED.tpm_present,
            evidence = EXCLUDED.evidence,
            observed_at_utc = EXCLUDED.observed_at_utc,
            ingest_date = EXCLUDED.ingest_date,
            source_upload_id = EXCLUDED.source_upload_id,
            wsc_antivirus = EXCLUDED.wsc_antivirus,
            wsc_auto_update = EXCLUDED.wsc_auto_update,
            wsc_firewall = EXCLUDED.wsc_firewall,
            wsc_internet_settings = EXCLUDED.wsc_internet_settings,
            wsc_uac = EXCLUDED.wsc_uac,
            wsc_service = EXCLUDED.wsc_service,
            weak_protocols = EXCLUDED.weak_protocols,
            os_install_date = EXCLUDED.os_install_date,
            last_patch_date = EXCLUDED.last_patch_date,
            hardware_manufacture_date = EXCLUDED.hardware_manufacture_date,
            sharing_settings = EXCLUDED.sharing_settings,
            internet_settings = EXCLUDED.internet_settings,
            boot_info = EXCLUDED.boot_info,
            login_history = EXCLUDED.login_history,
            system_integrity = EXCLUDED.system_integrity,
            authentication = EXCLUDED.authentication
        """,
        rows,
        page_size=200,
    )


def _ingest_user_settings_daily(
    cur,
    *,
    tenant_id: str,
    partner_id: str,
    device_id: str,
    ingest_date: date,
    source_upload_id: str | None,
    payload: Dict[str, Any],
) -> None:
    snapshots = payload.get("user_settings") or []
    if not isinstance(snapshots, list) or not snapshots:
        return

    rows: List[tuple] = []
    for snap in snapshots:
        if not isinstance(snap, dict):
            continue
        user_key = snap.get("user_key")
        if not user_key:
            continue
        day_local = _parse_date(snap.get("day_local"))
        if day_local is None:
            continue
        rows.append(
            (
                tenant_id,
                partner_id,
                device_id,
                user_key,
                day_local,
                snap.get("is_local_admin"),
                snap.get("screen_lock"),
                snap.get("screen_lock_timeout_seconds"),
                _to_jsonb(snap.get("settings")),
                _to_jsonb(snap.get("evidence")),
                _parse_datetime(
                    snap.get("observed_at_utc") or snap.get("collected_at_utc")
                ),
                ingest_date,
                source_upload_id,
                snap.get("username"),
                snap.get("last_failed_login_at"),
                snap.get("failed_login_count_since_success"),
            )
        )

    if not rows:
        return

    execute_values(
        cur,
        """
        INSERT INTO user_settings_daily (
            tenant_id, partner_id, device_id, user_key, day_local,
            is_local_admin, screen_lock, screen_lock_timeout_seconds,
            settings, evidence, observed_at_utc,
            ingest_date, source_upload_id,
            username, last_failed_login_at, failed_login_count_since_success
        )
        VALUES %s
        ON CONFLICT (device_id, user_key, day_local) DO UPDATE
        SET tenant_id = EXCLUDED.tenant_id,
            partner_id = EXCLUDED.partner_id,
            is_local_admin = EXCLUDED.is_local_admin,
            screen_lock = EXCLUDED.screen_lock,
            screen_lock_timeout_seconds = EXCLUDED.screen_lock_timeout_seconds,
            settings = EXCLUDED.settings,
            evidence = EXCLUDED.evidence,
            observed_at_utc = EXCLUDED.observed_at_utc,
            ingest_date = EXCLUDED.ingest_date,
            source_upload_id = EXCLUDED.source_upload_id,
            username = EXCLUDED.username,
            last_failed_login_at = EXCLUDED.last_failed_login_at,
            failed_login_count_since_success = EXCLUDED.failed_login_count_since_success
        """,
        rows,
        page_size=200,
    )


def _ingest_installed_software_events(
    cur,
    *,
    tenant_id: str,
    partner_id: str,
    device_id: str,
    ingest_date: date,
    source_upload_id: str | None,
    payload: Dict[str, Any],
) -> None:
    events = payload.get("installed_software") or []
    if not isinstance(events, list) or not events:
        return

    rows: List[tuple] = []
    for event in events:
        if not isinstance(event, dict):
            continue
        raw_id = event.get("id")
        if not raw_id:
            continue
        try:
            # psycopg2 does not always auto-adapt uuid.UUID objects, especially
            # when bulk inserting with execute_values(). Store a normalized
            # string representation instead; Postgres will cast to UUID.
            event_id = str(uuid.UUID(str(raw_id)))
        except ValueError:
            continue

        observed_at_utc = _parse_datetime(event.get("observed_at_utc"))
        if observed_at_utc is None:
            continue

        source = event.get("source")
        app_key = event.get("app_key")
        if not source or not app_key:
            continue

        rows.append(
            (
                event_id,
                tenant_id,
                partner_id,
                device_id,
                event.get("user_key"),
                source,
                app_key,
                event.get("bundle_id"),
                event.get("product_code"),
                event.get("app_name"),
                event.get("app_version"),
                event.get("publisher"),
                observed_at_utc,
                _parse_datetime(event.get("first_seen_at_utc")),
                _parse_datetime(event.get("last_seen_at_utc")),
                _parse_datetime(event.get("removed_at_utc")),
                ingest_date,
                source_upload_id,
            )
        )

    if not rows:
        return

    execute_values(
        cur,
        """
        INSERT INTO installed_software_events (
            id,
            tenant_id, partner_id, device_id,
            user_key, source, app_key, bundle_id, product_code,
            app_name, app_version, publisher,
            observed_at_utc, first_seen_at_utc, last_seen_at_utc, removed_at_utc,
            ingest_date, source_upload_id
        )
        VALUES %s
        ON CONFLICT (id) DO NOTHING
        """,
        rows,
        page_size=500,
    )


def process_ingest_date(target_date: date | None = None) -> None:
    aws_cfg = get_aws_config()
    s3_client = get_s3_client()

    if target_date is None:
        target_date = _yesterday_utc()

    logger.info(
        "Starting ingest for ingest_date=%s in bucket=%s",
        target_date,
        aws_cfg.usage_bucket,
    )

    affected_dates: Set[date] = set()
    affected_installed_software_devices: Set[tuple[str, str]] = set()
    objects_seen = 0
    uploads_ingested = 0
    uploads_skipped_unsupported_schema = 0
    uploads_skipped_missing_device_id = 0
    uploads_skipped_unknown_device = 0

    app_rollups_seen = 0
    web_rollups_seen = 0
    uploads_with_web_rollups = 0

    with get_connection() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                to_regclass('device_information') IS NOT NULL,
                to_regclass('device_settings_daily') IS NOT NULL,
                to_regclass('user_settings_daily') IS NOT NULL,
                to_regclass('installed_software_events') IS NOT NULL
            """
        )
        evidence_tables = cur.fetchone()
        evidence_enabled = bool(evidence_tables and all(evidence_tables))
        if not evidence_enabled:
            logger.info(
                "Evidence ingestion disabled (tables missing); run db/migrations/0002_evidence_tables.sql"
            )

        cur.execute(
            "SELECT to_regprocedure('public.refresh_installed_software_device(text,text)') IS NOT NULL"
        )
        installed_software_refresh_enabled = bool(cur.fetchone()[0])
        if not installed_software_refresh_enabled:
            logger.info(
                "Installed software aggregation disabled (refresh function missing); run db/migrations/0006_installed_software_aggregates.sql"
            )

        # Mark processed day status table
        cur.execute(
            """
            INSERT INTO usage_processed_days (ingest_date, status, last_run_at_utc)
            VALUES (%s, 'processing', NOW())
            ON CONFLICT (ingest_date) DO UPDATE
            SET status = 'processing',
                last_run_at_utc = EXCLUDED.last_run_at_utc
            """,
            (target_date,),
        )
        conn.commit()

        # Load each S3 object for this ingest_date
        for key in _iter_s3_objects_for_date(
            s3_client, aws_cfg.usage_bucket, target_date
        ):
            objects_seen += 1
            logger.info("Processing upload from key=%s", key)
            payload = _read_gzipped_json(s3_client, aws_cfg.usage_bucket, key)

            schema_version_raw = payload.get("schema_version")
            schema_version: int | None
            if isinstance(schema_version_raw, bool) or schema_version_raw is None:
                schema_version = None
            elif isinstance(schema_version_raw, int):
                schema_version = schema_version_raw
            elif isinstance(schema_version_raw, str):
                schema_version_str = schema_version_raw.strip()
                schema_version = (
                    int(schema_version_str) if schema_version_str.isdigit() else None
                )
            else:
                schema_version = None

            if schema_version != 1:
                # For now, only schema_version 1 is supported.
                uploads_skipped_unsupported_schema += 1
                logger.warning(
                    "Skipping upload with unsupported schema_version=%r from key=%s",
                    schema_version_raw,
                    key,
                )
                continue

            raw_device_id = payload.get("device_id")
            if raw_device_id is None:
                uploads_skipped_missing_device_id += 1
                continue
            # Agent payloads should provide device_id as a string (UUID), but we
            # defensively coerce to string so downstream calls are type-safe.
            if isinstance(raw_device_id, str):
                device_id = raw_device_id.strip()
            else:
                device_id = str(raw_device_id).strip()
            if not device_id:
                continue
            timezone_info = payload.get("timezone") or {}
            timezone_iana = timezone_info.get("iana")
            timezone_offset_minutes = timezone_info.get("offset_minutes_at_until")

            user_identity = payload.get("user_identity") or {}
            user_key = user_identity.get("user_key")
            username = user_identity.get("username")
            join_type = user_identity.get("join_type")

            # Look up device/tenant/partner
            cur.execute(
                """
                SELECT tenant_id, partner_id
                FROM devices
                WHERE id = %s
                """,
                (device_id,),
            )
            device_row = cur.fetchone()
            if not device_row:
                uploads_skipped_unknown_device += 1
                continue
            tenant_id, partner_id = device_row
            source_upload_id = payload.get("upload_id")

            app_rollups = payload.get("app_rollups") or []
            if not isinstance(app_rollups, list):
                logger.warning(
                    "Ignoring non-list app_rollups for upload_id=%s device_id=%s (type=%s)",
                    source_upload_id,
                    device_id,
                    type(app_rollups).__name__,
                )
                app_rollups = []

            web_rollups = payload.get("web_rollups") or []
            if not isinstance(web_rollups, list):
                logger.warning(
                    "Ignoring non-list web_rollups for upload_id=%s device_id=%s (type=%s)",
                    source_upload_id,
                    device_id,
                    type(web_rollups).__name__,
                )
                web_rollups = []

            app_rollups_seen += len(app_rollups)
            web_rollups_seen += len(web_rollups)
            if web_rollups:
                uploads_with_web_rollups += 1

            logger.debug(
                "Upload rollups: upload_id=%s device_id=%s app_rollups=%d web_rollups=%d",
                source_upload_id,
                device_id,
                len(app_rollups),
                len(web_rollups),
            )

            # Upsert user
            user_id = None
            if user_key:
                cur.execute(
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
                user_id = cur.fetchone()[0]

            # Evidence streams (optional)
            if evidence_enabled:
                installed_software = payload.get("installed_software") or []
                if isinstance(installed_software, list) and installed_software:
                    affected_installed_software_devices.add((tenant_id, device_id))
                _ingest_device_information(
                    cur,
                    tenant_id=tenant_id,
                    partner_id=partner_id,
                    device_id=device_id,
                    ingest_date=target_date,
                    source_upload_id=source_upload_id,
                    payload=payload,
                )
                _ingest_device_settings_daily(
                    cur,
                    tenant_id=tenant_id,
                    partner_id=partner_id,
                    device_id=device_id,
                    ingest_date=target_date,
                    source_upload_id=source_upload_id,
                    payload=payload,
                )
                _ingest_user_settings_daily(
                    cur,
                    tenant_id=tenant_id,
                    partner_id=partner_id,
                    device_id=device_id,
                    ingest_date=target_date,
                    source_upload_id=source_upload_id,
                    payload=payload,
                )
                _ingest_installed_software_events(
                    cur,
                    tenant_id=tenant_id,
                    partner_id=partner_id,
                    device_id=device_id,
                    ingest_date=target_date,
                    source_upload_id=source_upload_id,
                    payload=payload,
                )

            # Ingest app_activity
            for app in app_rollups:
                day_local_str = app.get("day_local")
                if not day_local_str:
                    continue
                activity_date = date.fromisoformat(day_local_str)
                affected_dates.add(activity_date)

                app_key = app.get("app_key")
                app_name = app.get("app_name")
                session_count = app.get("session_count") or 0
                total_active_ms = app.get("total_active_ms") or 0
                last_updated_at_utc = app.get("last_updated_at_utc")

                # Lookup application_id (may be null)
                application_id = None
                if app_key:
                    cur.execute(
                        """
                        SELECT id
                        FROM application_catalog
                        WHERE %s = ANY(app_keys)
                        """,
                        (app_key,),
                    )
                    app_row = cur.fetchone()
                    if app_row:
                        application_id = app_row[0]

                cur.execute(
                    """
                    INSERT INTO app_activity (
                        tenant_id, partner_id, device_id, user_id, user_key,
                        activity_date,
                        app_key, app_name,
                        application_id,
                        session_count, total_active_ms,
                        last_updated_at_utc,
                        timezone_iana, timezone_offset_minutes,
                        ingest_date, source_upload_id
                    )
                    VALUES (%s, %s, %s, %s, %s,
                            %s,
                            %s, %s,
                            %s,
                            %s, %s,
                            %s,
                            %s, %s,
                            %s, %s)
                    ON CONFLICT (tenant_id, user_id, activity_date, app_key, device_id)
                    DO UPDATE
                    SET session_count = EXCLUDED.session_count,
                        total_active_ms = EXCLUDED.total_active_ms,
                        last_updated_at_utc = EXCLUDED.last_updated_at_utc,
                        timezone_iana = EXCLUDED.timezone_iana,
                        timezone_offset_minutes = EXCLUDED.timezone_offset_minutes
                    """,
                    (
                        tenant_id,
                        partner_id,
                        device_id,
                        user_id,
                        user_key,
                        activity_date,
                        app_key,
                        app_name,
                        application_id,
                        session_count,
                        total_active_ms,
                        last_updated_at_utc,
                        timezone_iana,
                        timezone_offset_minutes,
                        target_date,
                        source_upload_id,
                    ),
                )

            # Ingest web_activity
            for web in web_rollups:
                day_local_str = web.get("day_local")
                if not day_local_str:
                    continue
                activity_date = date.fromisoformat(day_local_str)
                affected_dates.add(activity_date)

                browser = web.get("browser")
                domain = web.get("domain")
                session_count = web.get("session_count") or 0
                total_active_ms = web.get("total_active_ms") or 0
                last_updated_at_utc = web.get("last_updated_at_utc")

                application_id = None
                if domain:
                    cur.execute(
                        """
                        SELECT id
                        FROM application_catalog
                        WHERE %s = ANY(domain_keys)
                        """,
                        (domain,),
                    )
                    app_row = cur.fetchone()
                    if app_row:
                        application_id = app_row[0]

                cur.execute(
                    """
                    INSERT INTO web_activity (
                        tenant_id, partner_id, device_id, user_id, user_key,
                        activity_date,
                        browser, domain,
                        application_id,
                        session_count, total_active_ms,
                        last_updated_at_utc,
                        timezone_iana, timezone_offset_minutes,
                        ingest_date, source_upload_id
                    )
                    VALUES (%s, %s, %s, %s, %s,
                            %s,
                            %s, %s,
                            %s,
                            %s, %s,
                            %s,
                            %s, %s,
                            %s, %s)
                    ON CONFLICT (tenant_id, user_id, activity_date, domain, device_id)
                    DO UPDATE
                    SET session_count = EXCLUDED.session_count,
                        total_active_ms = EXCLUDED.total_active_ms,
                        last_updated_at_utc = EXCLUDED.last_updated_at_utc,
                        timezone_iana = EXCLUDED.timezone_iana,
                        timezone_offset_minutes = EXCLUDED.timezone_offset_minutes
                    """,
                    (
                        tenant_id,
                        partner_id,
                        device_id,
                        user_id,
                        user_key,
                        activity_date,
                        browser,
                        domain,
                        application_id,
                        session_count,
                        total_active_ms,
                        last_updated_at_utc,
                        timezone_iana,
                        timezone_offset_minutes,
                        target_date,
                        source_upload_id,
                    ),
                )

            uploads_ingested += 1

        # Refresh gold tables for affected dates
        for activity_date in affected_dates:
            cur.execute("SELECT refresh_usage_daily(%s)", (activity_date,))

        if installed_software_refresh_enabled:
            for tenant_id, device_id in affected_installed_software_devices:
                cur.execute(
                    "SELECT public.refresh_installed_software_device(%s, %s)",
                    (tenant_id, device_id),
                )

        # Mark processed day as complete
        cur.execute(
            """
            UPDATE usage_processed_days
            SET status = 'complete',
                last_run_at_utc = NOW()
            WHERE ingest_date = %s
            """,
            (target_date,),
        )

        conn.commit()

    if objects_seen == 0:
        logger.info("No S3 objects found for ingest_date=%s", target_date)
    else:
        logger.info(
            "Completed ingest for ingest_date=%s; objects_seen=%d uploads_ingested=%d "
            "skipped_unsupported_schema=%d skipped_missing_device_id=%d skipped_unknown_device=%d "
            "app_rollups_seen=%d web_rollups_seen=%d uploads_with_web_rollups=%d; affected activity_dates=%s",
            target_date,
            objects_seen,
            uploads_ingested,
            uploads_skipped_unsupported_schema,
            uploads_skipped_missing_device_id,
            uploads_skipped_unknown_device,
            app_rollups_seen,
            web_rollups_seen,
            uploads_with_web_rollups,
            sorted({d.isoformat() for d in affected_dates}),
        )


def main() -> None:
    target_date_str = os.environ.get("TARGET_INGEST_DATE")
    if target_date_str:
        target = date.fromisoformat(target_date_str)
        logger.info("Running upload_ingest with TARGET_INGEST_DATE=%s", target_date_str)
    else:
        target = None
        logger.info("Running upload_ingest with default target date (yesterday UTC)")

    try:
        process_ingest_date(target)
    except Exception as exc:
        logger.exception("Error during usage ingest run: %s", exc)
        raise


if __name__ == "__main__":
    main()
