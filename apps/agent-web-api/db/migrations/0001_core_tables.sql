-- Core tables for ScalePad Agent API.
-- Baseline schema for new environments (non-idempotent).

-- Authorization / tenancy mapping used by enrollment token management.
-- This table is intentionally minimal; some environments may have a richer schema.
CREATE TABLE public.partner_users (
  id bigserial PRIMARY KEY,
  sub text NOT NULL,
  partner_id text NULL,
  tenant_id text NULL,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX partner_users_sub_idx ON public.partner_users (sub);
CREATE INDEX partner_users_partner_id_idx ON public.partner_users (partner_id);
CREATE INDEX partner_users_tenant_id_idx ON public.partner_users (tenant_id);

-- Enrollment tokens (admin-issued) used to register devices.
CREATE TABLE public.enrollment_tokens (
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

CREATE INDEX enrollment_tokens_tenant_partner_idx
  ON public.enrollment_tokens (tenant_id, partner_id, created_at_utc DESC);

-- Devices registered by agents.
CREATE TABLE public.devices (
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

CREATE INDEX devices_tenant_id_idx ON public.devices (tenant_id);
CREATE INDEX devices_partner_id_idx ON public.devices (partner_id);
CREATE INDEX devices_last_seen_at_utc_idx ON public.devices (last_seen_at_utc);
CREATE UNIQUE INDEX devices_tenant_client_device_id_uniq
  ON public.devices (tenant_id, client_device_id)
  WHERE client_device_id IS NOT NULL;

-- Device tokens used for authenticated uploads.
CREATE TABLE public.device_tokens (
  id text PRIMARY KEY,
  device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
  tenant_id text NOT NULL,
  partner_id text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  issued_at_utc timestamptz NOT NULL DEFAULT NOW(),
  status text NOT NULL DEFAULT 'active'
);

CREATE INDEX device_tokens_device_id_idx ON public.device_tokens (device_id);
CREATE INDEX device_tokens_tenant_partner_idx ON public.device_tokens (tenant_id, partner_id);

-- Users observed in agent uploads (tenant-scoped).
CREATE TABLE public.users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id text NOT NULL,
  user_key text NOT NULL,
  username text NULL,
  join_type text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  updated_at_utc timestamptz NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_tenant_user_key_uniq
  ON public.users (tenant_id, user_key);

CREATE INDEX users_tenant_id_idx ON public.users (tenant_id);

-- Latest device posture snapshots.
CREATE TABLE public.device_information (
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

CREATE INDEX device_information_tenant_id_idx
  ON public.device_information (tenant_id);

-- Optional: keep department metadata for display.
CREATE TABLE public.departments (
  id text NOT NULL,
  tenant_id text NOT NULL,
  name text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, id)
);

-- Prevent overlapping effective date ranges for the same (tenant_id, user_key).
-- Requires btree_gist.
CREATE EXTENSION btree_gist;

-- Effective-dated department assignment (tenant-scoped, by user_key).
CREATE TABLE public.user_department_assignments (
  tenant_id text NOT NULL,
  user_key text NOT NULL,
  department_id text NOT NULL,
  effective_from date NOT NULL,
  effective_to date NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, user_key, effective_from),
  CONSTRAINT user_department_effective_range_valid CHECK (
    effective_to IS NULL OR effective_to > effective_from
  ),
  CONSTRAINT user_department_department_fk FOREIGN KEY (tenant_id, department_id)
    REFERENCES public.departments (tenant_id, id),
  CONSTRAINT user_department_no_overlap
    EXCLUDE USING gist (
      tenant_id WITH =,
      user_key WITH =,
      daterange(
        effective_from,
        COALESCE(effective_to, 'infinity'::date),
        '[)'
      ) WITH &&
    )
);

CREATE INDEX user_department_assignments_lookup_idx
  ON public.user_department_assignments (tenant_id, user_key, effective_from DESC);

-- Cursor tokens for externally-opaque cursor pagination.
CREATE TABLE pagination_cursors (
  token TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_pagination_cursors_expires_at_utc
  ON pagination_cursors (expires_at_utc);
