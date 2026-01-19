-- Core tables for ScalePad Agent API.
--
-- This repo intentionally uses plain SQL migrations. These definitions are
-- idempotent (CREATE IF NOT EXISTS / CREATE OR REPLACE) so they can be applied
-- to existing environments safely.

-- Authorization / tenancy mapping used by enrollment token management.
-- This table is intentionally minimal; some environments may have a richer schema.
CREATE TABLE IF NOT EXISTS public.partner_users (
  id bigserial PRIMARY KEY,
  sub text NOT NULL,
  partner_id text NULL,
  tenant_id text NULL,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS partner_users_sub_idx ON public.partner_users (sub);
CREATE INDEX IF NOT EXISTS partner_users_partner_id_idx ON public.partner_users (partner_id);
CREATE INDEX IF NOT EXISTS partner_users_tenant_id_idx ON public.partner_users (tenant_id);

-- Enrollment tokens (admin-issued) used to register devices.
CREATE TABLE IF NOT EXISTS public.enrollment_tokens (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  site_id text NULL,
  description text NOT NULL DEFAULT '',
  token_hash text NOT NULL UNIQUE,
  token_preview text NULL,
  max_uses integer NULL,
  remaining_uses integer NULL,
  expires_at_utc timestamptz NULL,
  status text NOT NULL DEFAULT 'active',
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS enrollment_tokens_tenant_partner_idx
  ON public.enrollment_tokens (tenant_id, partner_id, created_at_utc DESC);

-- Devices registered by agents.
CREATE TABLE IF NOT EXISTS public.devices (
  id text PRIMARY KEY,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  site_id text NULL,
  client_device_id text NULL,
  os text NOT NULL,
  os_version text NULL,
  agent_version text NOT NULL,
  installed_at_utc timestamptz NULL,
  last_seen_at_utc timestamptz NULL,
  status text NOT NULL DEFAULT 'active',
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS devices_tenant_id_idx ON public.devices (tenant_id);
CREATE INDEX IF NOT EXISTS devices_partner_id_idx ON public.devices (partner_id);
CREATE INDEX IF NOT EXISTS devices_last_seen_at_utc_idx ON public.devices (last_seen_at_utc);

-- Device tokens used for authenticated uploads.
CREATE TABLE IF NOT EXISTS public.device_tokens (
  id text PRIMARY KEY,
  device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  issued_at_utc timestamptz NOT NULL DEFAULT NOW(),
  status text NOT NULL DEFAULT 'active'
);

CREATE INDEX IF NOT EXISTS device_tokens_device_id_idx ON public.device_tokens (device_id);
CREATE INDEX IF NOT EXISTS device_tokens_tenant_partner_idx ON public.device_tokens (tenant_id, partner_id);

-- Users observed in agent uploads (tenant-scoped).
CREATE TABLE IF NOT EXISTS public.users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id text NOT NULL,
  user_key text NOT NULL,
  username text NULL,
  join_type text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  updated_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_user_key_uniq
  ON public.users (tenant_id, user_key);

CREATE INDEX IF NOT EXISTS users_tenant_id_idx ON public.users (tenant_id);

-- Raw-ish daily activity facts (device-level).
CREATE TABLE IF NOT EXISTS public.app_activity (
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
  user_id bigint NULL REFERENCES public.users (id) ON DELETE SET NULL,
  user_key text NULL,
  activity_date date NOT NULL,
  app_key text NULL,
  app_name text NULL,
  application_id bigint NULL,
  session_count bigint NOT NULL DEFAULT 0,
  total_active_ms bigint NOT NULL DEFAULT 0,
  last_updated_at_utc timestamptz NULL,
  timezone_iana text NULL,
  timezone_offset_minutes integer NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS app_activity_uniq
  ON public.app_activity (tenant_id, user_id, activity_date, app_key, device_id);
CREATE INDEX IF NOT EXISTS app_activity_tenant_date_idx ON public.app_activity (tenant_id, activity_date);
CREATE INDEX IF NOT EXISTS app_activity_tenant_user_date_idx ON public.app_activity (tenant_id, user_id, activity_date);
CREATE INDEX IF NOT EXISTS app_activity_tenant_user_key_date_idx ON public.app_activity (tenant_id, user_key, activity_date);

CREATE TABLE IF NOT EXISTS public.web_activity (
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
  user_id bigint NULL REFERENCES public.users (id) ON DELETE SET NULL,
  user_key text NULL,
  activity_date date NOT NULL,
  browser text NULL,
  domain text NULL,
  application_id bigint NULL,
  session_count bigint NOT NULL DEFAULT 0,
  total_active_ms bigint NOT NULL DEFAULT 0,
  last_updated_at_utc timestamptz NULL,
  timezone_iana text NULL,
  timezone_offset_minutes integer NULL,
  ingest_date date NOT NULL,
  source_upload_id text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS web_activity_uniq
  ON public.web_activity (tenant_id, user_id, activity_date, domain, device_id);
CREATE INDEX IF NOT EXISTS web_activity_tenant_date_idx ON public.web_activity (tenant_id, activity_date);
CREATE INDEX IF NOT EXISTS web_activity_tenant_user_date_idx ON public.web_activity (tenant_id, user_id, activity_date);
CREATE INDEX IF NOT EXISTS web_activity_tenant_user_key_date_idx ON public.web_activity (tenant_id, user_key, activity_date);

