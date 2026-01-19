-- Core tables for ScalePad Agent API (non-idempotent baseline).

CREATE EXTENSION pgcrypto;

-- Partners (customers).
CREATE TABLE partners (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Partner users (admin users).
CREATE TABLE partner_users (
  id uuid PRIMARY KEY,
  name text NULL,
  cognito_id text NOT NULL UNIQUE,
  role text NOT NULL,
  partner_id uuid NULL REFERENCES partners (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE partners
  ADD CONSTRAINT partners_created_by_fk FOREIGN KEY (created_by)
  REFERENCES partner_users (id) ON DELETE SET NULL;
ALTER TABLE partners
  ADD CONSTRAINT partners_updated_by_fk FOREIGN KEY (updated_by)
  REFERENCES partner_users (id) ON DELETE SET NULL;

-- Tenants (customer orgs).
CREATE TABLE tenants (
  id uuid PRIMARY KEY,
  partner_id uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Departments.
CREATE TABLE departments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Users (directory).
CREATE TABLE users (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  user_key text NOT NULL,
  department_id uuid NULL REFERENCES departments (id) ON DELETE SET NULL,
  username text NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_tenant_user_key_uniq
  ON users (tenant_id, user_key);

-- Enrollment tokens (admin-issued) used to register devices.
CREATE TABLE enrollment_tokens (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  site_id text NULL,
  description text NOT NULL DEFAULT '',
  token_hash text NOT NULL UNIQUE,
  token_preview text NULL,
  max_uses integer NULL,
  remaining_uses integer NULL,
  expires_at_utc timestamptz NULL,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX enrollment_tokens_tenant_partner_idx
  ON enrollment_tokens (tenant_id, partner_id, created_at DESC);

-- Devices registered by agents.
CREATE TABLE devices (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  unique_key text NULL,
  name text NULL,
  status text NULL,
  installed_at_utc timestamptz NULL,
  last_seen_at_utc timestamptz NULL,
  os_name text NULL,
  os_version text NULL,
  manufacturer text NULL,
  model text NULL,
  ram bigint NULL,
  cpu_cores integer NULL,
  cpu_model text NULL,
  chrome_version text NULL,
  edge_version text NULL,
  firefox_version text NULL,
  agent_version text NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX devices_tenant_id_idx ON devices (tenant_id);
CREATE INDEX devices_partner_id_idx ON devices (partner_id);
CREATE INDEX devices_last_seen_at_utc_idx ON devices (last_seen_at_utc);
CREATE UNIQUE INDEX devices_tenant_unique_key_uniq
  ON devices (tenant_id, unique_key)
  WHERE unique_key IS NOT NULL;

-- Device tokens used for authenticated uploads.
CREATE TABLE device_tokens (
  id uuid PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  issued_at_utc timestamptz NOT NULL DEFAULT NOW(),
  expires_at_utc timestamptz NULL,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX device_tokens_device_id_idx ON device_tokens (device_id);
CREATE INDEX device_tokens_tenant_partner_idx ON device_tokens (tenant_id, partner_id);

-- User-device map.
CREATE TABLE user_devices (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Device information reports.
CREATE TABLE device_information_report (
  id uuid PRIMARY KEY,
  user_device_id uuid NOT NULL REFERENCES user_devices (id) ON DELETE CASCADE,
  os text NULL,
  os_version text NULL,
  timestamp timestamptz NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Catalog categories.
CREATE TABLE catalog_categories (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Catalog applications.
CREATE TABLE catalog_applications (
  id uuid PRIMARY KEY,
  canonical_name text NOT NULL,
  type text NULL,
  vendor text NULL,
  category text NULL,
  logo text NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Catalog application <-> category join.
CREATE TABLE catalog_application_catalog_categories (
  id uuid PRIMARY KEY,
  catalog_application_id uuid NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  catalog_category_id uuid NOT NULL REFERENCES catalog_categories (id) ON DELETE CASCADE,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- URL patterns.
CREATE TABLE url_patterns (
  id uuid PRIMARY KEY,
  pattern text NOT NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Desktop aliases.
CREATE TABLE desktop_aliases (
  id uuid PRIMARY KEY,
  alias text NOT NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Apps.
CREATE TABLE apps (
  id uuid PRIMARY KEY,
  catalog_application_id uuid NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  license_count integer NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- Device deployments.
CREATE TABLE device_deployments (
  id uuid PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  enrollment_token_id uuid NOT NULL REFERENCES enrollment_tokens (id) ON DELETE CASCADE,
  enrollment_date timestamptz NULL,
  status text NULL,
  error_logs text[] NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

-- App usage reports (partitioned by activity_date).
CREATE TABLE app_usage_reports (
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES partners (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES catalog_applications (id) ON DELETE CASCADE,
  activity_date date NOT NULL,
  total_session_count bigint NOT NULL DEFAULT 0,
  total_active_ms bigint NOT NULL DEFAULT 0,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, activity_date, application_id, user_id)
) PARTITION BY RANGE (activity_date);

-- Cursor tokens for externally-opaque cursor pagination.
CREATE TABLE pagination_cursors (
  token TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NOT NULL,
  created_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_by uuid NULL REFERENCES partner_users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pagination_cursors_expires_at_utc
  ON pagination_cursors (expires_at_utc);
