-- ============================================================
-- ArcTime Admin, Complimentary Premium & Live Stripe Launch Migration
-- Run this in Supabase SQL Editor (bszdmkydzzujvctgihqk) AFTER premium-migration.sql.
-- Safe to rerun (idempotent).
-- ============================================================

-- 1. ADD PROTECTED is_admin FLAG ON PROFILES
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

-- Prevent clients from directly editing premium_until OR is_admin
CREATE OR REPLACE FUNCTION public.protect_profile_premium_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
       NEW.premium_until IS DISTINCT FROM OLD.premium_until
       OR NEW.is_admin IS DISTINCT FROM OLD.is_admin
     )
     AND current_setting('arctime.syncing_subscription', true) IS DISTINCT FROM 'on'
     AND COALESCE(auth.role(), '') NOT IN ('service_role', 'supabase_admin')
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.premium_until := OLD.premium_until;
    NEW.is_admin := OLD.is_admin;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_premium_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_premium_fields_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_premium_fields();

-- 2. ALLOW COMPLIMENTARY PROVIDER ON SUBSCRIPTIONS
-- ============================================================

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_provider_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_provider_check
  CHECK (provider IN ('preview', 'stripe', 'complimentary'));

-- 3. UPDATE SERVER-SIDE PREMIUM & ADMIN HELPERS
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_user_admin(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = target_user_id
      AND p.is_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_user_premium(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT
    public.is_user_admin(target_user_id)
    OR EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.user_id = target_user_id
        AND s.status = 'active'
        AND s.current_period_end > now()
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_user_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_premium(UUID) TO authenticated;

-- 4. ADMIN-ONLY RPCs TO MANAGE COMPLIMENTARY PREMIUM ACCOUNTS
-- ============================================================

CREATE OR REPLACE FUNCTION public.admin_set_complimentary_premium(
  target_username TEXT,
  enable_premium BOOLEAN DEFAULT true
)
RETURNS TABLE (
  user_id UUID,
  username TEXT,
  display_name TEXT,
  is_admin BOOLEAN,
  status TEXT,
  provider TEXT,
  current_period_end TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  caller_id UUID := auth.uid();
  clean_handle TEXT := lower(regexp_replace(trim(coalesce(target_username, '')), '^@+', ''));
  target_profile public.profiles%ROWTYPE;
BEGIN
  IF caller_id IS NULL OR NOT public.is_user_admin(caller_id) THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF clean_handle = '' THEN
    RAISE EXCEPTION 'Username is required';
  END IF;

  SELECT * INTO target_profile
  FROM public.profiles p
  WHERE lower(p.username) = clean_handle
  LIMIT 1;

  IF target_profile.id IS NULL THEN
    RAISE EXCEPTION 'User @% not found', clean_handle;
  END IF;

  IF NOT enable_premium AND target_profile.is_admin THEN
    RAISE EXCEPTION 'Cannot revoke complimentary Premium from an admin account';
  END IF;

  IF enable_premium THEN
    INSERT INTO public.subscriptions (
      user_id,
      plan,
      status,
      price_gbp_pence,
      currency,
      provider,
      stripe_customer_id,
      stripe_subscription_id,
      current_period_start,
      current_period_end,
      cancel_at_period_end,
      updated_at
    )
    VALUES (
      target_profile.id,
      'premium_monthly',
      'active',
      500,
      'gbp',
      'complimentary',
      NULL,
      NULL,
      now(),
      TIMESTAMPTZ '2099-12-31 23:59:59+00',
      false,
      now()
    )
    ON CONFLICT ON CONSTRAINT subscriptions_pkey DO UPDATE SET
      plan = 'premium_monthly',
      status = 'active',
      price_gbp_pence = 500,
      currency = 'gbp',
      provider = 'complimentary',
      stripe_customer_id = NULL,
      stripe_subscription_id = NULL,
      current_period_start = now(),
      current_period_end = TIMESTAMPTZ '2099-12-31 23:59:59+00',
      cancel_at_period_end = false,
      updated_at = now();
  ELSE
    UPDATE public.subscriptions
    SET status = 'expired',
        current_period_end = now(),
        cancel_at_period_end = false,
        updated_at = now()
    WHERE subscriptions.user_id = target_profile.id
      AND subscriptions.provider = 'complimentary';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.display_name,
    p.is_admin,
    COALESCE(s.status, 'expired') AS status,
    COALESCE(s.provider, 'complimentary') AS provider,
    s.current_period_end
  FROM public.profiles p
  LEFT JOIN public.subscriptions s ON s.user_id = p.id
  WHERE p.id = target_profile.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_complimentary_users()
RETURNS TABLE (
  user_id UUID,
  username TEXT,
  display_name TEXT,
  is_admin BOOLEAN,
  status TEXT,
  provider TEXT,
  current_period_end TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  caller_id UUID := auth.uid();
BEGIN
  IF caller_id IS NULL OR NOT public.is_user_admin(caller_id) THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.display_name,
    p.is_admin,
    COALESCE(s.status, 'active') AS status,
    COALESCE(s.provider, 'complimentary') AS provider,
    s.current_period_end
  FROM public.profiles p
  LEFT JOIN public.subscriptions s ON s.user_id = p.id
  WHERE p.is_admin = true
     OR (s.provider = 'complimentary' AND s.status = 'active' AND s.current_period_end > now())
  ORDER BY p.is_admin DESC, lower(p.username) ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_set_complimentary_premium(TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_complimentary_users() TO authenticated;

-- 5. DROP PREVIEW-MODE RPCs FOR LIVE LAUNCH SECURITY
-- ============================================================

DROP FUNCTION IF EXISTS public.activate_preview_premium();
DROP FUNCTION IF EXISTS public.cancel_preview_premium();
DROP FUNCTION IF EXISTS public.expire_preview_premium();

-- 6. CLEAN SANDBOX TEST WEBHOOK LOGS & GRANT DEFAULT ADMIN + DEMO PREMIUM
-- ============================================================

-- Remove Stripe Sandbox webhook test entries before switching to Live Mode
DELETE FROM public.stripe_webhook_events;

-- Remove any old Sandbox/Preview subscription rows before live launch
DELETE FROM public.subscriptions
WHERE provider = 'preview'
   OR stripe_customer_id IS NOT NULL;

-- Make arc_y7b (thisisaarav006@gmail.com) Admin + Permanent Complimentary Premium
DO $$
DECLARE
  admin_uid UUID;
  demo_uid UUID;
BEGIN
  PERFORM set_config('arctime.syncing_subscription', 'on', true);

  SELECT u.id INTO admin_uid
  FROM auth.users u
  WHERE lower(u.email) = 'thisisaarav006@gmail.com'
  LIMIT 1;

  IF admin_uid IS NULL THEN
    SELECT p.id INTO admin_uid
    FROM public.profiles p
    WHERE lower(p.username) = 'arc_y7b'
    LIMIT 1;
  END IF;

  IF admin_uid IS NOT NULL THEN
    UPDATE public.profiles
    SET is_admin = true,
        premium_until = TIMESTAMPTZ '2099-12-31 23:59:59+00'
    WHERE id = admin_uid;

    INSERT INTO public.subscriptions (
      user_id, plan, status, price_gbp_pence, currency, provider,
      stripe_customer_id, stripe_subscription_id,
      current_period_start, current_period_end, cancel_at_period_end, updated_at
    )
    VALUES (
      admin_uid, 'premium_monthly', 'active', 500, 'gbp', 'complimentary',
      NULL, NULL,
      now(), TIMESTAMPTZ '2099-12-31 23:59:59+00', false, now()
    )
    ON CONFLICT ON CONSTRAINT subscriptions_pkey DO UPDATE SET
      status = 'active',
      provider = 'complimentary',
      stripe_customer_id = NULL,
      stripe_subscription_id = NULL,
      current_period_start = now(),
      current_period_end = TIMESTAMPTZ '2099-12-31 23:59:59+00',
      cancel_at_period_end = false,
      updated_at = now();
  END IF;

  -- Make archub Permanent Complimentary Premium (Demo Account)
  SELECT p.id INTO demo_uid
  FROM public.profiles p
  WHERE lower(p.username) = 'archub'
  LIMIT 1;

  IF demo_uid IS NOT NULL THEN
    UPDATE public.profiles
    SET is_admin = false,
        premium_until = TIMESTAMPTZ '2099-12-31 23:59:59+00'
    WHERE id = demo_uid;

    INSERT INTO public.subscriptions (
      user_id, plan, status, price_gbp_pence, currency, provider,
      stripe_customer_id, stripe_subscription_id,
      current_period_start, current_period_end, cancel_at_period_end, updated_at
    )
    VALUES (
      demo_uid, 'premium_monthly', 'active', 500, 'gbp', 'complimentary',
      NULL, NULL,
      now(), TIMESTAMPTZ '2099-12-31 23:59:59+00', false, now()
    )
    ON CONFLICT ON CONSTRAINT subscriptions_pkey DO UPDATE SET
      status = 'active',
      provider = 'complimentary',
      stripe_customer_id = NULL,
      stripe_subscription_id = NULL,
      current_period_start = now(),
      current_period_end = TIMESTAMPTZ '2099-12-31 23:59:59+00',
      cancel_at_period_end = false,
      updated_at = now();
  END IF;
END
$$;
