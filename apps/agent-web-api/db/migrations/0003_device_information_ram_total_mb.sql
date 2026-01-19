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

