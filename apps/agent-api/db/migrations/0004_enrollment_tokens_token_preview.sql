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

