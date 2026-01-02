-- Local dev schema for docker-compose.
--
-- This is NOT a migration source-of-truth. The ingestion repo/team owns DDL for
-- the shared RDS. This exists only to let you run this API locally against a
-- compatible schema.

CREATE TABLE IF NOT EXISTS partner_users (
  sub TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('platform_admin','partner_admin','partner_editor','partner_viewer')),
  partner_id TEXT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','inactive','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS partners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','inactive','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','inactive','suspended')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS departments (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  tenant_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  username TEXT NULL,
  department_id BIGINT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_key)
);

CREATE TABLE IF NOT EXISTS user_department_history (
  tenant_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  department_id BIGINT NOT NULL,
  effective_from_date DATE NOT NULL,
  effective_to_date DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_key, effective_from_date)
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  client_device_id TEXT NULL,
  os TEXT NULL,
  os_version TEXT NULL,
  os_family TEXT NULL,
  agent_version TEXT NULL,
  installed_at_utc TIMESTAMPTZ NULL,
  last_seen_at_utc TIMESTAMPTZ NULL,
  status TEXT NULL
);

CREATE TABLE IF NOT EXISTS device_information (
  device_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  partner_id TEXT NULL,
  hostname TEXT NULL,
  os_family TEXT NULL,
  os_version TEXT NULL,
  os_build TEXT NULL,
  architecture TEXT NULL,
  manufacturer TEXT NULL,
  model TEXT NULL,
  cpu_model TEXT NULL,
  cpu_logical_cores INT NULL,
  ram_total_mb BIGINT NULL,
  details JSONB NULL,
  updated_at_utc TIMESTAMPTZ NULL,
  ingest_date DATE NULL,
  source_upload_id TEXT NULL,
  PRIMARY KEY (tenant_id, device_id, updated_at_utc)
);

CREATE TABLE IF NOT EXISTS device_settings_daily (
  tenant_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  day_local DATE NOT NULL,
  observed_at_utc TIMESTAMPTZ NULL,
  disk_encryption TEXT NULL,
  firewall TEXT NULL,
  screen_lock TEXT NULL,
  os_updates TEXT NULL,
  PRIMARY KEY (tenant_id, device_id, day_local)
);

CREATE TABLE IF NOT EXISTS installed_software_device_apps (
  tenant_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  app_name TEXT NULL,
  app_key TEXT NULL,
  app_version TEXT NULL,
  publisher TEXT NULL,
  source TEXT NULL,
  bundle_id TEXT NULL,
  product_code TEXT NULL,
  user_keys TEXT[] NULL,
  status TEXT NULL,
  devices_installed_count INT NULL,
  last_observed_at_utc TIMESTAMPTZ NULL,
  first_seen_at_utc TIMESTAMPTZ NULL,
  last_seen_at_utc TIMESTAMPTZ NULL,
  removed_at_utc TIMESTAMPTZ NULL,
  last_ingest_date DATE NULL,
  last_source_upload_id TEXT NULL
);

CREATE TABLE IF NOT EXISTS user_settings_daily (
  tenant_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  day_local DATE NOT NULL,
  observed_at_utc TIMESTAMPTZ NULL,
  mfa_enabled TEXT NULL,
  screen_lock TEXT NULL,
  os_updates TEXT NULL,
  PRIMARY KEY (tenant_id, device_id, user_key, day_local)
);

CREATE TABLE IF NOT EXISTS application_catalog (
  id BIGSERIAL PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  type TEXT NULL,
  vendor TEXT NULL,
  category TEXT NULL,
  app_keys TEXT[] NULL,
  domain_keys TEXT[] NULL
);

-- Serving layer (aggregated)
CREATE TABLE IF NOT EXISTS app_activity_department_daily (
  tenant_id TEXT NOT NULL,
  department_id BIGINT NOT NULL,
  activity_date DATE NOT NULL,
  application_id BIGINT NULL,
  app_key TEXT NULL,
  app_name TEXT NULL,
  total_active_ms BIGINT NOT NULL DEFAULT 0,
  session_count BIGINT NOT NULL DEFAULT 0,
  contributor_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, department_id, activity_date, application_id, app_key, app_name)
);

CREATE TABLE IF NOT EXISTS web_activity_department_daily (
  tenant_id TEXT NOT NULL,
  department_id BIGINT NOT NULL,
  activity_date DATE NOT NULL,
  domain TEXT NOT NULL,
  application_id BIGINT NULL,
  total_active_ms BIGINT NOT NULL DEFAULT 0,
  session_count BIGINT NOT NULL DEFAULT 0,
  contributor_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, department_id, activity_date, domain)
);

CREATE TABLE IF NOT EXISTS department_usage_daily (
  tenant_id TEXT NOT NULL,
  department_id BIGINT NOT NULL,
  activity_date DATE NOT NULL,
  total_active_ms BIGINT NOT NULL DEFAULT 0,
  total_session_count BIGINT NOT NULL DEFAULT 0,
  contributor_count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, department_id, activity_date)
);

CREATE INDEX IF NOT EXISTS idx_tenants_partner_id ON tenants (partner_id);
CREATE INDEX IF NOT EXISTS idx_departments_tenant_id ON departments (tenant_id);
CREATE INDEX IF NOT EXISTS idx_devices_tenant_id ON devices (tenant_id);
CREATE INDEX IF NOT EXISTS idx_users_tenant_id ON users (tenant_id);
CREATE INDEX IF NOT EXISTS idx_device_info_tenant_device ON device_information (tenant_id, device_id, updated_at_utc DESC);
CREATE INDEX IF NOT EXISTS idx_device_settings_tenant_device ON device_settings_daily (tenant_id, device_id, day_local DESC);
