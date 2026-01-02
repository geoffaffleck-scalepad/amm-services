-- Evidence tables (optional) for device posture + settings streams.
--
-- These are separated from core tables so environments can choose whether to
-- install them. The ECS ingest task checks for existence and skips evidence if
-- these tables are missing.

CREATE TABLE IF NOT EXISTS public.device_information (
  device_id text PRIMARY KEY,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  hostname text NULL,
  os_family text NULL,
  os_version text NULL,
  os_build text NULL,
  architecture text NULL,
  manufacturer text NULL,
  model text NULL,
  cpu_model text NULL,
  cpu_logical_cores integer NULL,
  ram_total_mb bigint NULL,
  details jsonb NULL,
  updated_at_utc timestamptz NOT NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS device_information_tenant_id_idx
  ON public.device_information (tenant_id);

CREATE TABLE IF NOT EXISTS public.device_settings_daily (
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  device_id text NOT NULL,
  day_local date NOT NULL,
  disk_encryption boolean NULL,
  firewall boolean NULL,
  firewall_block_all_incoming boolean NULL,
  auto_updates boolean NULL,
  uac_enabled boolean NULL,
  remote_desktop_enabled boolean NULL,
  screen_lock boolean NULL,
  screen_lock_timeout_seconds integer NULL,
  secure_boot boolean NULL,
  tpm_present boolean NULL,
  evidence jsonb NULL,
  observed_at_utc timestamptz NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, day_local)
);

CREATE INDEX IF NOT EXISTS device_settings_daily_tenant_day_idx
  ON public.device_settings_daily (tenant_id, day_local);

CREATE TABLE IF NOT EXISTS public.user_settings_daily (
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  device_id text NOT NULL,
  user_key text NOT NULL,
  day_local date NOT NULL,
  is_local_admin boolean NULL,
  screen_lock boolean NULL,
  screen_lock_timeout_seconds integer NULL,
  settings jsonb NULL,
  evidence jsonb NULL,
  observed_at_utc timestamptz NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (device_id, user_key, day_local)
);

CREATE INDEX IF NOT EXISTS user_settings_daily_tenant_day_idx
  ON public.user_settings_daily (tenant_id, day_local);

CREATE TABLE IF NOT EXISTS public.installed_software_events (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  device_id text NOT NULL,
  user_key text NULL,
  source text NOT NULL,
  app_key text NOT NULL,
  bundle_id text NULL,
  product_code text NULL,
  app_name text NULL,
  app_version text NULL,
  publisher text NULL,
  observed_at_utc timestamptz NOT NULL,
  first_seen_at_utc timestamptz NULL,
  last_seen_at_utc timestamptz NULL,
  removed_at_utc timestamptz NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS installed_software_events_tenant_observed_idx
  ON public.installed_software_events (tenant_id, observed_at_utc DESC);

