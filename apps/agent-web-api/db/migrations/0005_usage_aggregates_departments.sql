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
