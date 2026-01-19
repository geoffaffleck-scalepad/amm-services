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

