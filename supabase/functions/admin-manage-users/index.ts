// Supabase Edge Function: admin-manage-users
// Admin-only endpoint for listing, verifying, granting/revoking complimentary Premium,
// and deleting user accounts from ArcTime's in-app Settings Admin Panel.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration error.' }, 503);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: { user: caller }, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !caller) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    // Strictly enforce admin role from public.profiles
    const { data: callerProfile, error: callerProfileErr } = await adminClient
      .from('profiles')
      .select('id, is_admin')
      .eq('id', caller.id)
      .maybeSingle();

    if (callerProfileErr || !callerProfile?.is_admin) {
      return jsonResponse({ error: 'Forbidden: Admin access required.' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'list').trim().toLowerCase();

    if (action === 'list') {
      const [{ data: usersPage, error: listErr }, { data: profiles }, { data: subscriptions }] = await Promise.all([
        adminClient.auth.admin.listUsers({ page: 1, perPage: 200 }),
        adminClient.from('profiles').select('id, display_name, username, avatar_url, is_admin, premium_until, timezone, created_at'),
        adminClient.from('subscriptions').select('user_id, provider, status, current_period_end')
      ]);

      if (listErr) {
        return jsonResponse({ error: listErr.message || 'Failed to load accounts.' }, 500);
      }

      const profileMap = new Map<string, Record<string, unknown>>();
      for (const p of profiles || []) {
        profileMap.set(String(p.id), p);
      }

      const subMap = new Map<string, Record<string, unknown>>();
      for (const s of subscriptions || []) {
        subMap.set(String(s.user_id), s);
      }

      const nowMs = Date.now();
      const accounts = (usersPage?.users || []).map((u) => {
        const profile = profileMap.get(u.id) || {};
        const sub = subMap.get(u.id) || null;
        const meta = (u.user_metadata || {}) as Record<string, unknown>;
        const premiumUntil = (profile.premium_until as string | null) || (sub?.current_period_end as string | null) || null;
        const isAdmin = Boolean(profile.is_admin);
        const subActive = Boolean(
          sub &&
          (sub.status === 'active' || sub.status === 'trialing') &&
          (!sub.current_period_end || new Date(String(sub.current_period_end)).getTime() > nowMs)
        );
        const profilePremium = Boolean(premiumUntil && new Date(premiumUntil).getTime() > nowMs);

        return {
          id: u.id,
          email: u.email || '',
          email_confirmed: Boolean(u.email_confirmed_at),
          email_confirmed_at: u.email_confirmed_at || null,
          created_at: u.created_at || (profile.created_at as string) || null,
          last_sign_in_at: u.last_sign_in_at || null,
          display_name: String(profile.display_name || meta.display_name || 'Unnamed User'),
          username: String(profile.username || meta.username || ''),
          is_admin: isAdmin,
          is_premium: isAdmin || subActive || profilePremium,
          subscription_provider: sub ? String(sub.provider || '') : null,
          subscription_status: sub ? String(sub.status || '') : null,
          premium_until: premiumUntil
        };
      });

      // Admins first, then newest accounts first
      accounts.sort((a, b) => {
        if (a.is_admin !== b.is_admin) return a.is_admin ? -1 : 1;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });

      return jsonResponse({ accounts });
    }

    const targetUserId = String(body?.targetUserId || '').trim();
    if (!targetUserId) {
      return jsonResponse({ error: 'targetUserId is required.' }, 400);
    }

    if (action === 'delete') {
      if (targetUserId === caller.id) {
        return jsonResponse({ error: 'You cannot delete your own admin account.' }, 400);
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, is_admin, username')
        .eq('id', targetUserId)
        .maybeSingle();

      if (targetProfile?.is_admin) {
        return jsonResponse({ error: 'Admin accounts are protected and cannot be deleted here.' }, 400);
      }

      const { error: deleteErr } = await adminClient.auth.admin.deleteUser(targetUserId);
      if (deleteErr) {
        return jsonResponse({ error: deleteErr.message || 'Failed to delete user.' }, 500);
      }

      // Defensive cleanup in case profile row was orphaned
      await adminClient.from('profiles').delete().eq('id', targetUserId);

      return jsonResponse({ deleted: true, targetUserId });
    }

    if (action === 'confirm_email') {
      const { data: updated, error: confirmErr } = await adminClient.auth.admin.updateUserById(
        targetUserId,
        { email_confirm: true }
      );
      if (confirmErr) {
        return jsonResponse({ error: confirmErr.message || 'Failed to verify user email.' }, 500);
      }
      return jsonResponse({ confirmed: true, targetUserId, email_confirmed_at: updated?.user?.email_confirmed_at || null });
    }

    if (action === 'set_premium') {
      const enable = Boolean(body?.enable);
      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, is_admin, username')
        .eq('id', targetUserId)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: 'User profile not found.' }, 404);
      }
      if (!enable && targetProfile.is_admin) {
        return jsonResponse({ error: 'Cannot revoke Premium from an Admin account.' }, 400);
      }

      if (enable) {
        const forever = '2099-12-31T23:59:59Z';
        const { error: subErr } = await adminClient
          .from('subscriptions')
          .upsert({
            user_id: targetUserId,
            provider: 'complimentary',
            status: 'active',
            price_gbp_pence: 500,
            current_period_start: new Date().toISOString(),
            current_period_end: forever,
            cancel_at_period_end: false
          }, { onConflict: 'user_id' });
        if (subErr) return jsonResponse({ error: subErr.message }, 500);

        const { error: profErr } = await adminClient
          .from('profiles')
          .update({ premium_until: forever })
          .eq('id', targetUserId);
        if (profErr) return jsonResponse({ error: profErr.message }, 500);
      } else {
        const { error: subErr } = await adminClient
          .from('subscriptions')
          .update({
            status: 'canceled',
            current_period_end: new Date().toISOString(),
            cancel_at_period_end: false
          })
          .eq('user_id', targetUserId)
          .eq('provider', 'complimentary');
        if (subErr) return jsonResponse({ error: subErr.message }, 500);

        const { error: profErr } = await adminClient
          .from('profiles')
          .update({ premium_until: null })
          .eq('id', targetUserId);
        if (profErr) return jsonResponse({ error: profErr.message }, 500);
      }

      return jsonResponse({ updated: true, targetUserId, enable });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error('admin-manage-users error:', err);
    return jsonResponse({ error: (err as Error)?.message || 'Internal server error' }, 500);
  }
});
