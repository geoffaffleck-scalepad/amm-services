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

