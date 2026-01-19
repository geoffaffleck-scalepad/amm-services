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


-- Align device_information RAM field with agent payloads.
--
-- Agents send `ram_total_mb`, and we only care about megabytes.
-- Older ingests may have written `ram_total_bytes`.
--
-- This migration is idempotent and safe to run multiple times.

DO $$
BEGIN
  IF to_regclass('public.device_information') IS NULL THEN
    -- Evidence tables not installed in this environment.
    RETURN;
  END IF;

  -- If the old bytes column exists, convert it to MB and replace it.
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'device_information'
      AND column_name = 'ram_total_bytes'
  ) THEN
    -- Ensure the target column exists.
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'device_information'
        AND column_name = 'ram_total_mb'
    ) THEN
      ALTER TABLE public.device_information
        ADD COLUMN ram_total_mb bigint;
    END IF;

    -- Backfill MB for rows that only have bytes (integer division; floor).
    UPDATE public.device_information
    SET ram_total_mb = (ram_total_bytes / 1048576)
    WHERE ram_total_mb IS NULL
      AND ram_total_bytes IS NOT NULL;

    -- Drop the old column so schema matches current ingestion.
    ALTER TABLE public.device_information
      DROP COLUMN ram_total_bytes;
  END IF;
END $$;


-- Store a non-secret token preview to help humans identify enrollment tokens.
--
-- We never store the raw enrollment token (only token_hash), but we want to
-- display a short preview in list/get responses so admins can tell tokens apart.
-- This preview is not sufficient to authenticate.

DO $$
BEGIN
  IF to_regclass('public.enrollment_tokens') IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'enrollment_tokens'
      AND column_name = 'token_preview'
  ) THEN
    ALTER TABLE public.enrollment_tokens
      ADD COLUMN token_preview text;
  END IF;
END $$;

-- Daily "gold" aggregates for API serving, including department at time of activity.
--
-- Key idea: department is not joined at query time. Instead, we stamp department_id
-- onto daily aggregates based on an effective-dated user->department assignment,
-- evaluated against the activity_date (agent-reported local day).

-- Optional: keep department metadata for display.
CREATE TABLE IF NOT EXISTS public.departments (
  id text NOT NULL,
  tenant_id text NOT NULL,
  name text NULL,
  created_at_utc timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, id)
);

-- Some environments already have a `departments` table where only `id` is
-- unique/primary-keyed. Since `user_department_assignments` references
-- (tenant_id, id), we must ensure (tenant_id, id) is backed by a UNIQUE/PK
-- constraint in the referenced table.
DO $$
BEGIN
  IF to_regclass('public.departments') IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name
     AND kcu.table_schema = tc.table_schema
     AND kcu.table_name = tc.table_name
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'departments'
      AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE')
    GROUP BY tc.constraint_name
    HAVING COUNT(*) = 2
       AND SUM(CASE WHEN kcu.column_name = 'tenant_id' THEN 1 ELSE 0 END) = 1
       AND SUM(CASE WHEN kcu.column_name = 'id' THEN 1 ELSE 0 END) = 1
  ) THEN
    ALTER TABLE public.departments
      ADD CONSTRAINT departments_tenant_id_uniq
      UNIQUE (tenant_id, id);
  END IF;
END $$;

-- Effective-dated department assignment (tenant-scoped, by user_key).
CREATE TABLE IF NOT EXISTS public.user_department_assignments (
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
    REFERENCES public.departments (tenant_id, id)
);

DO $$
BEGIN
  IF to_regclass('public.user_department_assignments') IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_department_department_fk'
      AND conrelid = 'public.user_department_assignments'::regclass
  ) THEN
    ALTER TABLE public.user_department_assignments
      DROP CONSTRAINT user_department_department_fk;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_department_assignments'
      AND column_name = 'department_id'
      AND data_type <> 'text'
  ) THEN
    ALTER TABLE public.user_department_assignments
      ALTER COLUMN department_id TYPE text USING department_id::text;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_department_department_fk'
      AND conrelid = 'public.user_department_assignments'::regclass
  ) THEN
    ALTER TABLE public.user_department_assignments
      ADD CONSTRAINT user_department_department_fk FOREIGN KEY (tenant_id, department_id)
      REFERENCES public.departments (tenant_id, id);
  END IF;
END $$;

-- Prevent overlapping effective date ranges for the same (tenant_id, user_key).
-- This requires btree_gist (available on Postgres/RDS by default in most environments).
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_department_no_overlap'
      AND conrelid = 'public.user_department_assignments'::regclass
  ) THEN
    ALTER TABLE public.user_department_assignments
      ADD CONSTRAINT user_department_no_overlap
      EXCLUDE USING gist (
        tenant_id WITH =,
        user_key WITH =,
        daterange(
          effective_from,
          COALESCE(effective_to, 'infinity'::date),
          '[)'
        ) WITH &&
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS user_department_assignments_lookup_idx
  ON public.user_department_assignments (tenant_id, user_key, effective_from DESC);

-- Devices: treat `devices.id` as an internal identifier and `client_device_id` as an external identifier.
--
-- We want to be able to re-enroll the same underlying device (as identified by the agent)
-- and map it back to a single internal device row per tenant.
--
-- This migration adds a uniqueness constraint on (tenant_id, client_device_id) when the
-- external id is present.
--
-- Idempotent and safe to re-run.

DO $$
BEGIN
  IF to_regclass('public.devices') IS NULL THEN
    RETURN;
  END IF;

  -- Normalize empty strings to NULL so the unique index doesn't treat "" as a real ID.
  UPDATE public.devices
  SET client_device_id = NULL
  WHERE client_device_id IS NOT NULL
    AND BTRIM(client_device_id) = '';

  -- Ensure we have a supporting lookup index (also used for uniqueness).
  IF NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'devices_tenant_client_device_id_uniq'
  ) THEN
    CREATE UNIQUE INDEX devices_tenant_client_device_id_uniq
      ON public.devices (tenant_id, client_device_id)
      WHERE client_device_id IS NOT NULL;
  END IF;
END $$;

-- Cursor tokens for externally-opaque cursor pagination.
-- These are short-lived and are safe to delete/expire.

CREATE TABLE IF NOT EXISTS pagination_cursors (
  token TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at_utc TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pagination_cursors_expires_at_utc
  ON pagination_cursors (expires_at_utc);

