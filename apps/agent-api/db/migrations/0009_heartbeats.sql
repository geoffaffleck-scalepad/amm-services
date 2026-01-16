-- Heartbeat records from agent devices.
--
-- Stores heartbeat signals sent by agents to track device liveness and
-- user session information.
CREATE TABLE
    IF NOT EXISTS public.heartbeats (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        tenant_id text NOT NULL,
        partner_id text NOT NULL,
        device_id text NOT NULL REFERENCES public.devices (id) ON DELETE CASCADE,
        agent_version text NOT NULL,
        user_key text NULL,
        username text NULL,
        join_type text NULL,
        generated_at_utc timestamptz NOT NULL,
        received_at_utc timestamptz NOT NULL,
        created_at_utc timestamptz NOT NULL DEFAULT NOW ()
    );

CREATE INDEX IF NOT EXISTS heartbeats_device_id_idx ON public.heartbeats (device_id);

CREATE INDEX IF NOT EXISTS heartbeats_tenant_id_idx ON public.heartbeats (tenant_id);

CREATE INDEX IF NOT EXISTS heartbeats_generated_at_utc_idx ON public.heartbeats (generated_at_utc DESC);

CREATE INDEX IF NOT EXISTS heartbeats_device_generated_idx ON public.heartbeats (device_id, generated_at_utc DESC);