-- Aggregated installed software ("gold table") for API serving.
--
-- Goal: one row per (tenant_id, device_id, app_name) with a JSON object that
-- lists all user_keys that have a record for that app on that device.
--
-- This is designed to be refreshed by the ingest worker after loading
-- installed_software_events.

DO $$
BEGIN
  IF to_regclass('public.installed_software_events') IS NULL THEN
    -- Evidence tables not installed in this environment.
    RETURN;
  END IF;

  CREATE TABLE IF NOT EXISTS public.installed_software_device_apps (
    tenant_id text NOT NULL,
    device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
    app_name text NOT NULL,

    -- Latest observed metadata for convenience.
    app_key text NULL,
    app_version text NULL,
    publisher text NULL,
    source text NULL,
    bundle_id text NULL,
    product_code text NULL,

    -- JSON object: {"user_keys": ["...", "..."]}
    user_keys jsonb NOT NULL,

    -- Derived status for display/querying convenience.
    -- Policy: 'installed' unless removed_at_utc is present.
    status text NOT NULL DEFAULT 'installed',

    last_observed_at_utc timestamptz NOT NULL,
    first_seen_at_utc timestamptz NULL,
    last_seen_at_utc timestamptz NULL,
    removed_at_utc timestamptz NULL,

    last_ingest_date date NULL,
    last_source_upload_id text NULL,

    created_at_utc timestamptz NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, device_id, app_name)
  );

  CREATE INDEX IF NOT EXISTS installed_software_device_apps_tenant_device_idx
    ON public.installed_software_device_apps (tenant_id, device_id);
  CREATE INDEX IF NOT EXISTS installed_software_device_apps_tenant_idx
    ON public.installed_software_device_apps (tenant_id);

  -- Backwards/partial install safety: ensure newly-added columns exist.
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'installed_software_device_apps'
      AND column_name = 'status'
  ) THEN
    ALTER TABLE public.installed_software_device_apps
      ADD COLUMN status text NOT NULL DEFAULT 'installed';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.refresh_installed_software_device(
  p_tenant_id text,
  p_device_id text
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF to_regclass('public.installed_software_events') IS NULL
     OR to_regclass('public.installed_software_device_apps') IS NULL THEN
    RETURN;
  END IF;

  -- Idempotent rebuild for a single device.
  DELETE FROM public.installed_software_device_apps
  WHERE tenant_id = p_tenant_id
    AND device_id = p_device_id;

  WITH base AS (
    SELECT
      tenant_id,
      device_id,
      COALESCE(NULLIF(BTRIM(app_name), ''), app_key) AS app_name_norm,
      user_key,
      source,
      app_key,
      bundle_id,
      product_code,
      app_version,
      publisher,
      observed_at_utc,
      first_seen_at_utc,
      last_seen_at_utc,
      removed_at_utc,
      ingest_date,
      source_upload_id
    FROM public.installed_software_events
    WHERE tenant_id = p_tenant_id
      AND device_id = p_device_id
  ),
  latest AS (
    SELECT DISTINCT ON (tenant_id, device_id, app_name_norm)
      tenant_id,
      device_id,
      app_name_norm AS app_name,
      app_key,
      app_version,
      publisher,
      source,
      bundle_id,
      product_code,
      observed_at_utc AS last_observed_at_utc,
      first_seen_at_utc,
      last_seen_at_utc,
      removed_at_utc,
      ingest_date AS last_ingest_date,
      source_upload_id AS last_source_upload_id
    FROM base
    ORDER BY tenant_id, device_id, app_name_norm, observed_at_utc DESC
  ),
  users AS (
    SELECT
      tenant_id,
      device_id,
      app_name_norm AS app_name,
      jsonb_build_object(
        'user_keys',
        COALESCE(
          jsonb_agg(DISTINCT user_key ORDER BY user_key) FILTER (WHERE user_key IS NOT NULL),
          '[]'::jsonb
        )
      ) AS user_keys
    FROM base
    GROUP BY tenant_id, device_id, app_name_norm
  )
  INSERT INTO public.installed_software_device_apps (
    tenant_id,
    device_id,
    app_name,
    app_key,
    app_version,
    publisher,
    source,
    bundle_id,
    product_code,
    user_keys,
    status,
    last_observed_at_utc,
    first_seen_at_utc,
    last_seen_at_utc,
    removed_at_utc,
    last_ingest_date,
    last_source_upload_id
  )
  SELECT
    l.tenant_id,
    l.device_id,
    l.app_name,
    l.app_key,
    l.app_version,
    l.publisher,
    l.source,
    l.bundle_id,
    l.product_code,
    u.user_keys,
    CASE
      WHEN l.removed_at_utc IS NOT NULL THEN 'uninstalled'
      ELSE 'installed'
    END,
    l.last_observed_at_utc,
    l.first_seen_at_utc,
    l.last_seen_at_utc,
    l.removed_at_utc,
    l.last_ingest_date,
    l.last_source_upload_id
  FROM latest l
  JOIN users u
    ON u.tenant_id = l.tenant_id
   AND u.device_id = l.device_id
   AND u.app_name = l.app_name;
END;
$$;
