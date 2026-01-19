-- Device enrollment tracking and user-device relationships.
--
-- These tables support the enhanced enrollment flow:
-- 1. Track each enrollment attempt (success or error)
-- 2. Link users to devices they've enrolled/logged into
-- 3. Store error log references for failed enrollments
-- Device enrollments table - tracks each enrollment attempt
CREATE TABLE
    IF NOT EXISTS public.device_enrollments (
        id text PRIMARY KEY,
        device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
        enrollment_token_id text NOT NULL REFERENCES public.enrollment_tokens (id) ON DELETE CASCADE,
        tenant_id text NOT NULL,
        partner_id text NOT NULL,
        user_id bigint NULL REFERENCES public.users (id) ON DELETE SET NULL,
        status text NOT NULL CHECK (status IN ('success', 'error')),
        error_message text NULL,
        s3_error_log_key text NULL,
        created_at_utc timestamptz NOT NULL DEFAULT NOW ()
    );

CREATE INDEX IF NOT EXISTS device_enrollments_device_id_idx ON public.device_enrollments (device_id);

CREATE INDEX IF NOT EXISTS device_enrollments_tenant_id_idx ON public.device_enrollments (tenant_id);

CREATE INDEX IF NOT EXISTS device_enrollments_enrollment_token_id_idx ON public.device_enrollments (enrollment_token_id);

CREATE INDEX IF NOT EXISTS device_enrollments_status_idx ON public.device_enrollments (status);

-- Device users table - tracks user-device relationships
CREATE TABLE
    IF NOT EXISTS public.device_users (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
        user_id bigint NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
        tenant_id text NOT NULL,
        is_enrolling_user boolean NOT NULL DEFAULT false,
        enrolled_at_utc timestamptz NULL,
        first_seen_at_utc timestamptz NOT NULL DEFAULT NOW (),
        last_seen_at_utc timestamptz NOT NULL DEFAULT NOW (),
        created_at_utc timestamptz NOT NULL DEFAULT NOW ()
    );

CREATE UNIQUE INDEX IF NOT EXISTS device_users_device_user_uniq ON public.device_users (device_id, user_id);

CREATE INDEX IF NOT EXISTS device_users_device_id_idx ON public.device_users (device_id);

CREATE INDEX IF NOT EXISTS device_users_user_id_idx ON public.device_users (user_id);

CREATE INDEX IF NOT EXISTS device_users_tenant_id_idx ON public.device_users (tenant_id);

-- Note: The devices.status column doesn't have a CHECK constraint, so we just need
-- to handle 'error' status in the application code. If you have a CHECK constraint,
-- you would need to ALTER it here.
-- 'active' - Device is successfully enrolled and operational
-- 'error' - Device failed enrollment (error details in device_enrollments)
-- 'retired' - Device is no longer in use
-- 'blocked' - Device has been blocked by admin