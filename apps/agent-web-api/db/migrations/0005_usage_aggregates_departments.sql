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

-- Ensure fact tables have user_key available for downstream aggregates.
DO $$
BEGIN
  IF to_regclass('public.app_activity') IS NOT NULL THEN
    ALTER TABLE public.app_activity
      ADD COLUMN IF NOT EXISTS user_key text;
  END IF;
  IF to_regclass('public.web_activity') IS NOT NULL THEN
    ALTER TABLE public.web_activity
      ADD COLUMN IF NOT EXISTS user_key text;
  END IF;
END $$;

-- Serving aggregates
CREATE TABLE IF NOT EXISTS public.usage_daily_app_tenant (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  app_key text NOT NULL,
  application_id bigint NULL,
  app_name text NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, app_key)
);

CREATE INDEX IF NOT EXISTS usage_daily_app_tenant_date_idx
  ON public.usage_daily_app_tenant (tenant_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_app_tenant_activity_date_idx
  ON public.usage_daily_app_tenant (activity_date);

CREATE TABLE IF NOT EXISTS public.usage_daily_app_department (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  department_id text NOT NULL,
  app_key text NOT NULL,
  application_id bigint NULL,
  app_name text NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  active_user_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, department_id, app_key)
);

CREATE INDEX IF NOT EXISTS usage_daily_app_department_date_idx
  ON public.usage_daily_app_department (tenant_id, department_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_app_department_activity_date_idx
  ON public.usage_daily_app_department (activity_date);

CREATE TABLE IF NOT EXISTS public.usage_daily_app_user (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  user_key text NOT NULL,
  department_id text NULL,
  app_key text NOT NULL,
  application_id bigint NULL,
  app_name text NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, user_key, app_key)
);

CREATE INDEX IF NOT EXISTS usage_daily_app_user_date_idx
  ON public.usage_daily_app_user (tenant_id, user_key, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_app_user_department_date_idx
  ON public.usage_daily_app_user (tenant_id, department_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_app_user_activity_date_idx
  ON public.usage_daily_app_user (activity_date);

CREATE TABLE IF NOT EXISTS public.usage_daily_web_tenant (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  domain text NOT NULL,
  application_id bigint NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, domain)
);

CREATE INDEX IF NOT EXISTS usage_daily_web_tenant_date_idx
  ON public.usage_daily_web_tenant (tenant_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_web_tenant_activity_date_idx
  ON public.usage_daily_web_tenant (activity_date);

CREATE TABLE IF NOT EXISTS public.usage_daily_web_department (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  department_id text NOT NULL,
  domain text NOT NULL,
  application_id bigint NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  active_user_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, department_id, domain)
);

CREATE INDEX IF NOT EXISTS usage_daily_web_department_date_idx
  ON public.usage_daily_web_department (tenant_id, department_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_web_department_activity_date_idx
  ON public.usage_daily_web_department (activity_date);

CREATE TABLE IF NOT EXISTS public.usage_daily_web_user (
  tenant_id text NOT NULL,
  activity_date date NOT NULL,
  user_key text NOT NULL,
  department_id text NULL,
  domain text NOT NULL,
  application_id bigint NULL,
  session_count bigint NOT NULL,
  total_active_ms bigint NOT NULL,
  active_device_count bigint NOT NULL,
  last_source_updated_at_utc timestamptz NULL,
  last_ingest_date date NULL,
  PRIMARY KEY (tenant_id, activity_date, user_key, domain)
);

CREATE INDEX IF NOT EXISTS usage_daily_web_user_date_idx
  ON public.usage_daily_web_user (tenant_id, user_key, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_web_user_department_date_idx
  ON public.usage_daily_web_user (tenant_id, department_id, activity_date);
CREATE INDEX IF NOT EXISTS usage_daily_web_user_activity_date_idx
  ON public.usage_daily_web_user (activity_date);

-- Rebuild all daily aggregates for a given activity_date.
CREATE OR REPLACE FUNCTION public.refresh_usage_daily(p_activity_date date)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  -- If base tables are not present in this environment, do nothing.
  IF to_regclass('public.app_activity') IS NULL OR to_regclass('public.web_activity') IS NULL THEN
    RETURN;
  END IF;

  -- Clear prior aggregates for this day (idempotent rebuild).
  DELETE FROM public.usage_daily_app_user WHERE activity_date = p_activity_date;
  DELETE FROM public.usage_daily_app_department WHERE activity_date = p_activity_date;
  DELETE FROM public.usage_daily_app_tenant WHERE activity_date = p_activity_date;
  DELETE FROM public.usage_daily_web_user WHERE activity_date = p_activity_date;
  DELETE FROM public.usage_daily_web_department WHERE activity_date = p_activity_date;
  DELETE FROM public.usage_daily_web_tenant WHERE activity_date = p_activity_date;

  -- Tenant-level app aggregates.
  INSERT INTO public.usage_daily_app_tenant (
    tenant_id, activity_date,
    app_key, application_id, app_name,
    session_count, total_active_ms, active_device_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    a.tenant_id,
    a.activity_date,
    a.app_key,
    MAX(a.application_id),
    MAX(a.app_name),
    SUM(a.session_count)::bigint,
    SUM(a.total_active_ms)::bigint,
    COUNT(DISTINCT a.device_id)::bigint,
    MAX(a.last_updated_at_utc),
    MAX(a.ingest_date)
  FROM public.app_activity a
  WHERE a.activity_date = p_activity_date
    AND a.app_key IS NOT NULL
  GROUP BY a.tenant_id, a.activity_date, a.app_key;

  -- User-level app aggregates (department stamped as-of activity_date).
  INSERT INTO public.usage_daily_app_user (
    tenant_id, activity_date,
    user_key, department_id,
    app_key, application_id, app_name,
    session_count, total_active_ms, active_device_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    a.tenant_id,
    a.activity_date,
    COALESCE(a.user_key, u.user_key) AS user_key,
    dept.department_id,
    a.app_key,
    MAX(a.application_id),
    MAX(a.app_name),
    SUM(a.session_count)::bigint,
    SUM(a.total_active_ms)::bigint,
    COUNT(DISTINCT a.device_id)::bigint,
    MAX(a.last_updated_at_utc),
    MAX(a.ingest_date)
  FROM public.app_activity a
  LEFT JOIN public.users u
    ON u.id = a.user_id
   AND u.tenant_id = a.tenant_id
  LEFT JOIN LATERAL (
    SELECT uda.department_id
    FROM public.user_department_assignments uda
    WHERE uda.tenant_id = a.tenant_id
      AND uda.user_key = COALESCE(a.user_key, u.user_key)
      AND uda.effective_from <= a.activity_date
      AND (uda.effective_to IS NULL OR a.activity_date < uda.effective_to)
    ORDER BY uda.effective_from DESC
    LIMIT 1
  ) dept ON TRUE
  WHERE a.activity_date = p_activity_date
    AND COALESCE(a.user_key, u.user_key) IS NOT NULL
    AND a.app_key IS NOT NULL
  GROUP BY
    a.tenant_id, a.activity_date,
    COALESCE(a.user_key, u.user_key), dept.department_id,
    a.app_key;

  -- Department-level app aggregates (only rows with a department assignment).
  INSERT INTO public.usage_daily_app_department (
    tenant_id, activity_date,
    department_id,
    app_key, application_id, app_name,
    session_count, total_active_ms,
    active_device_count, active_user_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    a.tenant_id,
    a.activity_date,
    dept.department_id,
    a.app_key,
    MAX(a.application_id),
    MAX(a.app_name),
    SUM(a.session_count)::bigint,
    SUM(a.total_active_ms)::bigint,
    COUNT(DISTINCT a.device_id)::bigint,
    COUNT(DISTINCT COALESCE(a.user_key, u.user_key))::bigint,
    MAX(a.last_updated_at_utc),
    MAX(a.ingest_date)
  FROM public.app_activity a
  LEFT JOIN public.users u
    ON u.id = a.user_id
   AND u.tenant_id = a.tenant_id
  JOIN LATERAL (
    SELECT uda.department_id
    FROM public.user_department_assignments uda
    WHERE uda.tenant_id = a.tenant_id
      AND uda.user_key = COALESCE(a.user_key, u.user_key)
      AND uda.effective_from <= a.activity_date
      AND (uda.effective_to IS NULL OR a.activity_date < uda.effective_to)
    ORDER BY uda.effective_from DESC
    LIMIT 1
  ) dept ON TRUE
  WHERE a.activity_date = p_activity_date
    AND COALESCE(a.user_key, u.user_key) IS NOT NULL
    AND a.app_key IS NOT NULL
  GROUP BY
    a.tenant_id, a.activity_date,
    dept.department_id,
    a.app_key;

  -- Tenant-level web aggregates.
  INSERT INTO public.usage_daily_web_tenant (
    tenant_id, activity_date,
    domain, application_id,
    session_count, total_active_ms, active_device_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    w.tenant_id,
    w.activity_date,
    w.domain,
    MAX(w.application_id),
    SUM(w.session_count)::bigint,
    SUM(w.total_active_ms)::bigint,
    COUNT(DISTINCT w.device_id)::bigint,
    MAX(w.last_updated_at_utc),
    MAX(w.ingest_date)
  FROM public.web_activity w
  WHERE w.activity_date = p_activity_date
    AND w.domain IS NOT NULL
  GROUP BY w.tenant_id, w.activity_date, w.domain;

  -- User-level web aggregates (department stamped as-of activity_date).
  INSERT INTO public.usage_daily_web_user (
    tenant_id, activity_date,
    user_key, department_id,
    domain, application_id,
    session_count, total_active_ms, active_device_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    w.tenant_id,
    w.activity_date,
    COALESCE(w.user_key, u.user_key) AS user_key,
    dept.department_id,
    w.domain,
    MAX(w.application_id),
    SUM(w.session_count)::bigint,
    SUM(w.total_active_ms)::bigint,
    COUNT(DISTINCT w.device_id)::bigint,
    MAX(w.last_updated_at_utc),
    MAX(w.ingest_date)
  FROM public.web_activity w
  LEFT JOIN public.users u
    ON u.id = w.user_id
   AND u.tenant_id = w.tenant_id
  LEFT JOIN LATERAL (
    SELECT uda.department_id
    FROM public.user_department_assignments uda
    WHERE uda.tenant_id = w.tenant_id
      AND uda.user_key = COALESCE(w.user_key, u.user_key)
      AND uda.effective_from <= w.activity_date
      AND (uda.effective_to IS NULL OR w.activity_date < uda.effective_to)
    ORDER BY uda.effective_from DESC
    LIMIT 1
  ) dept ON TRUE
  WHERE w.activity_date = p_activity_date
    AND COALESCE(w.user_key, u.user_key) IS NOT NULL
    AND w.domain IS NOT NULL
  GROUP BY
    w.tenant_id, w.activity_date,
    COALESCE(w.user_key, u.user_key), dept.department_id,
    w.domain;

  -- Department-level web aggregates (only rows with a department assignment).
  INSERT INTO public.usage_daily_web_department (
    tenant_id, activity_date,
    department_id,
    domain, application_id,
    session_count, total_active_ms,
    active_device_count, active_user_count,
    last_source_updated_at_utc, last_ingest_date
  )
  SELECT
    w.tenant_id,
    w.activity_date,
    dept.department_id,
    w.domain,
    MAX(w.application_id),
    SUM(w.session_count)::bigint,
    SUM(w.total_active_ms)::bigint,
    COUNT(DISTINCT w.device_id)::bigint,
    COUNT(DISTINCT COALESCE(w.user_key, u.user_key))::bigint,
    MAX(w.last_updated_at_utc),
    MAX(w.ingest_date)
  FROM public.web_activity w
  LEFT JOIN public.users u
    ON u.id = w.user_id
   AND u.tenant_id = w.tenant_id
  JOIN LATERAL (
    SELECT uda.department_id
    FROM public.user_department_assignments uda
    WHERE uda.tenant_id = w.tenant_id
      AND uda.user_key = COALESCE(w.user_key, u.user_key)
      AND uda.effective_from <= w.activity_date
      AND (uda.effective_to IS NULL OR w.activity_date < uda.effective_to)
    ORDER BY uda.effective_from DESC
    LIMIT 1
  ) dept ON TRUE
  WHERE w.activity_date = p_activity_date
    AND COALESCE(w.user_key, u.user_key) IS NOT NULL
    AND w.domain IS NOT NULL
  GROUP BY
    w.tenant_id, w.activity_date,
    dept.department_id,
    w.domain;
END;
$$;

-- Backwards-compatible wrapper (older code paths call this).
CREATE OR REPLACE FUNCTION public.refresh_usage_daily_app_user(p_activity_date date)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.refresh_usage_daily(p_activity_date);
END;
$$;
