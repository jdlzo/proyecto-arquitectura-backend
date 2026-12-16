CREATE TABLE IF NOT EXISTS public.registration_verifications (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  last_sent_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  verified_at TIMESTAMPTZ,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_registration_verifications_expires_at
  ON public.registration_verifications (expires_at)
  WHERE verified_at IS NULL;

ALTER TABLE public.registration_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.registration_verifications FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Permitir registro de usuarios" ON public.users;
DROP POLICY IF EXISTS "registro anon" ON public.users;
