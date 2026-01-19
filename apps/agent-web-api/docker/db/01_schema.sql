CREATE EXTENSION pgcrypto;

CREATE TABLE partners (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE partner_users (
  id UUID PRIMARY KEY,
  name TEXT NULL,
  cognito_id TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL,
  partner_id UUID NULL REFERENCES partners (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE partners
  ADD CONSTRAINT partners_created_by_fk FOREIGN KEY (created_by)
  REFERENCES partner_users (id) ON DELETE SET NULL;
ALTER TABLE partners
  ADD CONSTRAINT partners_updated_by_fk FOREIGN KEY (updated_by)
  REFERENCES partner_users (id) ON DELETE SET NULL;

CREATE TABLE tenants (
  id UUID PRIMARY KEY,
  partner_id UUID NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE departments (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  user_key TEXT NOT NULL,
  department_id UUID NULL REFERENCES departments (id) ON DELETE SET NULL,
  username TEXT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_tenant_user_key_uniq
  ON users (tenant_id, user_key);

CREATE TABLE enrollment_tokens (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  site_id TEXT NULL,
  description TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL UNIQUE,
  token_preview TEXT NULL,
  max_uses INT NULL,
  remaining_uses INT NULL,
  expires_at_utc TIMESTAMPTZ NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE devices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  unique_key TEXT NULL,
  name TEXT NULL,
  status TEXT NULL,
  installed_at_utc TIMESTAMPTZ NULL,
  last_seen_at_utc TIMESTAMPTZ NULL,
  os_name TEXT NULL,
  os_version TEXT NULL,
  manufacturer TEXT NULL,
  model TEXT NULL,
  ram BIGINT NULL,
  cpu_cores INT NULL,
  cpu_model TEXT NULL,
  chrome_version TEXT NULL,
  edge_version TEXT NULL,
  firefox_version TEXT NULL,
  agent_version TEXT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX devices_tenant_unique_key_uniq
  ON devices (tenant_id, unique_key)
  WHERE unique_key IS NOT NULL;

CREATE TABLE device_tokens (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  issued_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_devices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE device_information_report (
  id UUID PRIMARY KEY,
  user_device_id UUID NOT NULL REFERENCES user_devices (id) ON DELETE CASCADE,
  os TEXT NULL,
  os_version TEXT NULL,
  timestamp TIMESTAMPTZ NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE catalog_categories (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE catalog_applications (
  id UUID PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  type TEXT NULL,
  vendor TEXT NULL,
  category TEXT NULL,
  logo TEXT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE catalog_application_catalog_categories (
  id UUID PRIMARY KEY,
  catalog_application_id UUID NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  catalog_category_id UUID NOT NULL REFERENCES catalog_categories (id) ON DELETE CASCADE,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE url_patterns (
  id UUID PRIMARY KEY,
  pattern TEXT NOT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE desktop_aliases (
  id UUID PRIMARY KEY,
  alias TEXT NOT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE apps (
  id UUID PRIMARY KEY,
  catalog_application_id UUID NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  license_count INT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE device_deployments (
  id UUID PRIMARY KEY,
  device_id UUID NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  enrollment_token_id UUID NOT NULL REFERENCES enrollment_tokens (id) ON DELETE CASCADE,
  enrollment_date TIMESTAMPTZ NULL,
  status TEXT NULL,
  error_logs TEXT[] NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE app_usage_reports (
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  total_session_count BIGINT NOT NULL DEFAULT 0,
  total_active_ms BIGINT NOT NULL DEFAULT 0,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, activity_date, application_id, user_id)
) PARTITION BY RANGE (activity_date);

CREATE TABLE pagination_cursors (
  token TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NOT NULL,
  created_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_by UUID NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pagination_cursors_expires_at_utc
  ON pagination_cursors (expires_at_utc);
