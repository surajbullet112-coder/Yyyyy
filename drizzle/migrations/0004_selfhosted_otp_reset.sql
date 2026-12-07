-- Phase 2: Self-Hosted OTP & Password Reset Tokens (PostgreSQL 10+ compatible)
CREATE TABLE IF NOT EXISTS public.auth_otps (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  purpose text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_otps_identifier_purpose ON public.auth_otps (identifier, purpose);
CREATE INDEX IF NOT EXISTS idx_auth_otps_expires_at ON public.auth_otps (expires_at);
