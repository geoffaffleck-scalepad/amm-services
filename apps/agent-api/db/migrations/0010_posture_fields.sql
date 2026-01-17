-- New posture fields for device_information, device_settings_daily, and user_settings_daily.
--
-- These fields support additional agent posture data including:
-- - USB devices, unsigned apps, exposed ports (device_information)
-- - Windows Security Center status, weak protocols, sharing/network settings (device_settings_daily)
-- - Username and failed login tracking (user_settings_daily)

-- Skip if evidence tables are not installed in this environment.
DO $$
BEGIN
  IF to_regclass('public.device_information') IS NULL THEN
    RAISE NOTICE 'Evidence tables not installed; skipping posture fields migration.';
    RETURN;
  END IF;

  -- ============================================================
  -- device_information: new JSONB columns for security posture
  -- ============================================================

  -- USB devices connected to the device
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_information' AND column_name = 'usb_devices'
  ) THEN
    ALTER TABLE public.device_information ADD COLUMN usb_devices jsonb NULL;
  END IF;

  -- Apps with missing/invalid code signatures
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_information' AND column_name = 'unsigned_apps'
  ) THEN
    ALTER TABLE public.device_information ADD COLUMN unsigned_apps jsonb NULL;
  END IF;

  -- Potentially insecure network ports
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_information' AND column_name = 'exposed_ports'
  ) THEN
    ALTER TABLE public.device_information ADD COLUMN exposed_ports jsonb NULL;
  END IF;

  -- ============================================================
  -- device_settings_daily: Windows Security Center + posture
  -- ============================================================

  -- Windows Security Center status fields
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_antivirus'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_antivirus text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_auto_update'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_auto_update text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_firewall'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_firewall text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_internet_settings'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_internet_settings text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_uac'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_uac text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'wsc_service'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN wsc_service text NULL;
  END IF;

  -- Weak/legacy protocol states
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'weak_protocols'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN weak_protocols jsonb NULL;
  END IF;

  -- System dates
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'os_install_date'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN os_install_date text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'last_patch_date'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN last_patch_date text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'hardware_manufacture_date'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN hardware_manufacture_date text NULL;
  END IF;

  -- Network/sharing configuration
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'sharing_settings'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN sharing_settings jsonb NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'internet_settings'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN internet_settings jsonb NULL;
  END IF;

  -- Boot and login info
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'boot_info'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN boot_info jsonb NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'login_history'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN login_history jsonb NULL;
  END IF;

  -- macOS system integrity (SIP/Gatekeeper)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'system_integrity'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN system_integrity jsonb NULL;
  END IF;

  -- Authentication/MFA indicators
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'device_settings_daily' AND column_name = 'authentication'
  ) THEN
    ALTER TABLE public.device_settings_daily ADD COLUMN authentication jsonb NULL;
  END IF;

  -- ============================================================
  -- user_settings_daily: username and failed login tracking
  -- ============================================================

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_settings_daily' AND column_name = 'username'
  ) THEN
    ALTER TABLE public.user_settings_daily ADD COLUMN username text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_settings_daily' AND column_name = 'last_failed_login_at'
  ) THEN
    ALTER TABLE public.user_settings_daily ADD COLUMN last_failed_login_at text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_settings_daily' AND column_name = 'failed_login_count_since_success'
  ) THEN
    ALTER TABLE public.user_settings_daily ADD COLUMN failed_login_count_since_success integer NULL;
  END IF;

END $$;
