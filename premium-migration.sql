-- ============================================================
-- ArcTime Premium Schema (£5/month) — Run in Supabase SQL Editor
-- Run AFTER migration.sql and chat-migration.sql.
-- Safe to rerun (idempotent).
-- ============================================================

-- 1. EXTEND PROFILES WITH PRIVACY LEVEL & MIRRORED PREMIUM TIMESTAMP
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS privacy_level TEXT DEFAULT 'freebusy';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;

-- Prevent clients from directly editing their own premium_until column.
-- Only the subscriptions sync trigger (or service_role) may change it.
CREATE OR REPLACE FUNCTION public.protect_profile_premium_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.premium_until IS DISTINCT FROM OLD.premium_until
     AND current_setting('arctime.syncing_subscription', true) IS DISTINCT FROM 'on'
     AND COALESCE(auth.role(), '') NOT IN ('service_role', 'supabase_admin')
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.premium_until := OLD.premium_until;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_premium_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_premium_fields_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_premium_fields();

-- ============================================================
-- 2. SUBSCRIPTIONS TABLE (£5.00/month GBP, Stripe-ready)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'premium_monthly',
  status TEXT NOT NULL DEFAULT 'expired' CHECK (status IN ('active', 'canceled', 'expired', 'past_due')),
  price_gbp_pence INTEGER NOT NULL DEFAULT 500 CHECK (price_gbp_pence > 0),
  currency TEXT NOT NULL DEFAULT 'gbp',
  provider TEXT NOT NULL DEFAULT 'preview' CHECK (provider IN ('preview', 'stripe')),
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscriptions_status_period_idx
  ON public.subscriptions (status, current_period_end);

-- Idempotency table so duplicate/retried Stripe webhook deliveries are safely ignored
CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_webhook_events FROM anon, authenticated, PUBLIC;

CREATE OR REPLACE FUNCTION public.sync_profile_premium_until()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('arctime.syncing_subscription', 'on', true);

  IF TG_OP = 'DELETE' THEN
    UPDATE public.profiles
    SET premium_until = NULL
    WHERE id = OLD.user_id;
    RETURN OLD;
  END IF;

  UPDATE public.profiles
  SET premium_until = CASE
    WHEN NEW.status = 'active' AND NEW.current_period_end > now() THEN NEW.current_period_end
    ELSE NULL
  END
  WHERE id = NEW.user_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_subscription_changed ON public.subscriptions;
CREATE TRIGGER on_subscription_changed
  AFTER INSERT OR UPDATE OR DELETE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_premium_until();

-- Server-side source-of-truth helpers (SECURITY DEFINER to avoid RLS recursion)
CREATE OR REPLACE FUNCTION public.is_user_premium(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.user_id = target_user_id
      AND s.status = 'active'
      AND s.current_period_end > now()
  );
$$;

CREATE OR REPLACE FUNCTION public.are_accepted_friends(user_a UUID, user_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.friendships f
    WHERE f.user_id_1 = LEAST(user_a, user_b)
      AND f.user_id_2 = GREATEST(user_a, user_b)
  );
$$;

-- ============================================================
-- 3. PREVIEW-MODE BILLING RPCs (Drop these when switching to live Stripe)
-- ============================================================

CREATE OR REPLACE FUNCTION public.activate_preview_premium()
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  result_row public.subscriptions;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.subscriptions (
    user_id,
    plan,
    status,
    price_gbp_pence,
    currency,
    provider,
    current_period_start,
    current_period_end,
    cancel_at_period_end,
    updated_at
  )
  VALUES (
    uid,
    'premium_monthly',
    'active',
    500,
    'gbp',
    'preview',
    now(),
    now() + interval '1 month',
    false,
    now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan = 'premium_monthly',
    status = 'active',
    price_gbp_pence = 500,
    currency = 'gbp',
    provider = 'preview',
    current_period_start = now(),
    current_period_end = now() + interval '1 month',
    cancel_at_period_end = false,
    updated_at = now()
  RETURNING * INTO result_row;

  RETURN result_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_preview_premium()
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  result_row public.subscriptions;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.subscriptions
  SET cancel_at_period_end = true,
      updated_at = now()
  WHERE user_id = uid
    AND provider = 'preview'
  RETURNING * INTO result_row;

  RETURN result_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_preview_premium()
RETURNS public.subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  result_row public.subscriptions;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.subscriptions
  SET status = 'expired',
      current_period_end = now(),
      cancel_at_period_end = false,
      updated_at = now()
  WHERE user_id = uid
    AND provider = 'preview'
  RETURNING * INTO result_row;

  RETURN result_row;
END;
$$;

-- ============================================================
-- 4. PREMIUM GROUP CHATS TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.group_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (name ~ '[^[:space:]]' AND char_length(name) <= 80),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_chat_members (
  group_id UUID NOT NULL REFERENCES public.group_chats(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS group_chat_members_user_idx
  ON public.group_chat_members (user_id);

CREATE TABLE IF NOT EXISTS public.group_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.group_chats(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (content ~ '[^[:space:]]' AND char_length(content) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS group_messages_group_created_idx
  ON public.group_messages (group_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.is_group_member(target_group_id UUID, target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_chat_members m
    WHERE m.group_id = target_group_id
      AND m.user_id = target_user_id
  );
$$;

-- ============================================================
-- 5. BLOCKED-TIME SUB-PERIODS TABLE (e.g. School subjects inside a blocked slot)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.event_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (title ~ '[^[:space:]]' AND char_length(title) <= 100),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS event_periods_event_idx
  ON public.event_periods (event_id, sort_order, start_time);

-- ============================================================
-- 6. ENABLE ROW LEVEL SECURITY & POLICIES
-- ============================================================

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_periods ENABLE ROW LEVEL SECURITY;

-- 6a. SUBSCRIPTIONS (read own only; writes exclusively via RPC or Stripe webhook service_role)
DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.subscriptions FROM anon;
REVOKE ALL ON public.subscriptions FROM PUBLIC;
GRANT SELECT ON public.subscriptions TO authenticated;

-- 6b. GROUP CHATS (visible to members so expired users see Renew Premium lock; create/edit requires Premium)
DROP POLICY IF EXISTS "group_chats_select_member" ON public.group_chats;
CREATE POLICY "group_chats_select_member" ON public.group_chats
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_group_member(id, auth.uid())
  );

DROP POLICY IF EXISTS "group_chats_insert_premium" ON public.group_chats;
CREATE POLICY "group_chats_insert_premium" ON public.group_chats
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_user_premium(auth.uid())
  );

DROP POLICY IF EXISTS "group_chats_update_owner_premium" ON public.group_chats;
CREATE POLICY "group_chats_update_owner_premium" ON public.group_chats
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() AND public.is_user_premium(auth.uid()))
  WITH CHECK (created_by = auth.uid() AND public.is_user_premium(auth.uid()));

DROP POLICY IF EXISTS "group_chats_delete_owner_premium" ON public.group_chats;
CREATE POLICY "group_chats_delete_owner_premium" ON public.group_chats
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() AND public.is_user_premium(auth.uid()));

-- 6c. GROUP CHAT MEMBERS (strict Premium-to-Premium membership)
DROP POLICY IF EXISTS "group_chat_members_select" ON public.group_chat_members;
CREATE POLICY "group_chat_members_select" ON public.group_chat_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_group_member(group_id, auth.uid())
  );

DROP POLICY IF EXISTS "group_chat_members_insert_premium_only" ON public.group_chat_members;
CREATE POLICY "group_chat_members_insert_premium_only" ON public.group_chat_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_user_premium(auth.uid())
    AND public.is_user_premium(user_id)
    AND (
      (
        user_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.group_chats gc
          WHERE gc.id = group_id
            AND gc.created_by = auth.uid()
        )
      )
      OR (
        public.is_group_member(group_id, auth.uid())
        AND public.are_accepted_friends(auth.uid(), user_id)
      )
    )
  );

DROP POLICY IF EXISTS "group_chat_members_delete" ON public.group_chat_members;
CREATE POLICY "group_chat_members_delete" ON public.group_chat_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      public.is_user_premium(auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.group_chats gc
        WHERE gc.id = group_id
          AND gc.created_by = auth.uid()
      )
    )
  );

-- 6d. GROUP MESSAGES (strictly requires active Premium + membership; history preserved if expired)
DROP POLICY IF EXISTS "group_messages_select_premium_member" ON public.group_messages;
CREATE POLICY "group_messages_select_premium_member" ON public.group_messages
  FOR SELECT TO authenticated
  USING (
    public.is_group_member(group_id, auth.uid())
    AND public.is_user_premium(auth.uid())
  );

DROP POLICY IF EXISTS "group_messages_insert_premium_member" ON public.group_messages;
CREATE POLICY "group_messages_insert_premium_member" ON public.group_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_group_member(group_id, auth.uid())
    AND public.is_user_premium(auth.uid())
  );

-- 6e. EVENT PERIODS (Premium-to-Premium visibility; visible on Free/Busy privacy, hidden on Private)
DROP POLICY IF EXISTS "event_periods_select_premium_only" ON public.event_periods;
CREATE POLICY "event_periods_select_premium_only" ON public.event_periods
  FOR SELECT TO authenticated
  USING (
    public.is_user_premium(auth.uid())
    AND public.is_user_premium(user_id)
    AND (
      user_id = auth.uid()
      OR (
        public.are_accepted_friends(auth.uid(), user_id)
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = user_id
            AND COALESCE(p.privacy_level, 'freebusy') <> 'private'
        )
      )
    )
  );

DROP POLICY IF EXISTS "event_periods_insert_own_premium" ON public.event_periods;
CREATE POLICY "event_periods_insert_own_premium" ON public.event_periods
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_user_premium(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_id
        AND e.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "event_periods_update_own_premium" ON public.event_periods;
CREATE POLICY "event_periods_update_own_premium" ON public.event_periods
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_user_premium(auth.uid()))
  WITH CHECK (user_id = auth.uid() AND public.is_user_premium(auth.uid()));

DROP POLICY IF EXISTS "event_periods_delete_own_premium" ON public.event_periods;
CREATE POLICY "event_periods_delete_own_premium" ON public.event_periods
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.is_user_premium(auth.uid()));

-- Grants
REVOKE ALL ON public.group_chats FROM anon, PUBLIC;
REVOKE ALL ON public.group_chat_members FROM anon, PUBLIC;
REVOKE ALL ON public.group_messages FROM anon, PUBLIC;
REVOKE ALL ON public.event_periods FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.group_chats TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.group_chat_members TO authenticated;
GRANT SELECT, INSERT ON public.group_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_periods TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_user_premium(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.activate_preview_premium() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_preview_premium() TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_preview_premium() TO authenticated;

-- ============================================================
-- 7. ENABLE REALTIME FOR PREMIUM TABLES
-- ============================================================

DO $$
DECLARE
  realtime_table TEXT;
BEGIN
  FOREACH realtime_table IN ARRAY ARRAY[
    'subscriptions',
    'group_chats',
    'group_chat_members',
    'group_messages',
    'event_periods'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = realtime_table
    ) THEN
      EXECUTE format(
        'ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',
        realtime_table
      );
    END IF;
  END LOOP;
END
$$;
