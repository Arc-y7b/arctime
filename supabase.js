/**
 * Supabase client initialisation and data helpers for ArcTime.
 * All browser-side queries use the anon key — RLS enforces permissions.
 */

const SUPABASE_URL = 'https://bszdmkydzzujvctgihqk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Wyo_dz2gBAhc6Xg46R8qvg_UPRLIS73';
// Billing mode: 'stripe' uses Supabase Edge Functions + Stripe Checkout/Portal/Webhooks
const ARCTIME_BILLING_MODE = 'stripe';

function arctimeGetBillingMode() {
  return ARCTIME_BILLING_MODE;
}

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true
  }
});

// ============================================================
// AUTH
// ============================================================

async function arctimeVerifyEmailDomain(email) {
  try {
    const { data, error } = await sb.functions.invoke('verify-email-domain', {
      body: { email: String(email || '').trim() }
    });
    if (error) {
      return { data: null, error };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

async function arctimeResendVerificationEmail(email) {
  const redirectUrl = window.location.origin + window.location.pathname;
  const { data, error } = await sb.auth.resend({
    type: 'signup',
    email: String(email || '').trim(),
    options: {
      emailRedirectTo: redirectUrl
    }
  });
  if (error) return { error };
  return { data };
}

async function arctimeSignUp(email, password, displayName, username) {
  const redirectUrl = window.location.origin + window.location.pathname;
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: redirectUrl,
      data: {
        display_name: displayName.trim(),
        username: username.trim().toLowerCase().replace(/^@+/, '')
      }
    }
  });
  if (error) return { error };

  return { data };
}

async function arctimeSignIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({
    email: email.trim(),
    password
  });
  if (error) return { error };
  return { data };
}

async function arctimeSignOut() {
  const { error } = await sb.auth.signOut();
  return { error };
}

async function arctimeGetSession() {
  const { data, error } = await sb.auth.getSession();
  if (error) return { session: null, error };
  return { session: data.session, error: null };
}

function arctimeOnAuth(callback) {
  return sb.auth.onAuthStateChange(callback);
}

// ============================================================
// PROFILES
// ============================================================

async function arctimeGetProfile(userId) {
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  return { data, error };
}

async function arctimeCreateProfile(profile) {
  const { data, error } = await sb
    .from('profiles')
    .insert(profile)
    .select()
    .single();
  return { data, error };
}

async function arctimeUpdateProfile(userId, updates) {
  const { data, error } = await sb
    .from('profiles')
    .upsert({ id: userId, ...updates })
    .select()
    .single();
  return { data, error };
}

async function arctimeSearchUsers(query) {
  const { data, error } = await sb
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
    .limit(10);
  return { data, error };
}

async function arctimeGetProfileByUsername(username) {
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('username', username)
    .maybeSingle();
  return { data, error };
}

// ============================================================
// EVENTS
// ============================================================

async function arctimeGetEvents(startDay, endDay) {
  let query = sb.from('events').select('*, event_attendees(user_id)');
  if (startDay !== undefined) query = query.gte('day_index', startDay);
  if (endDay !== undefined) query = query.lte('day_index', endDay);
  const { data, error } = await query.order('day_index').order('start_time');
  return { data, error };
}

async function arctimeCreateEvent(event) {
  const { data, error } = await sb
    .from('events')
    .insert(event)
    .select()
    .single();
  if (error && /event_date/i.test(error.message || '')) {
    return {
      data: null,
      error: new Error(
        "Database is missing the 'event_date' column on public.events. " +
        "Please run the updated migration.sql in your Supabase SQL Editor."
      )
    };
  }
  return { data, error };
}

async function arctimeUpdateEvent(eventId, updates) {
  const { data, error } = await sb
    .from('events')
    .update(updates)
    .eq('id', eventId)
    .select()
    .maybeSingle();
  if (error) {
    if (/event_date/i.test(error.message || '')) {
      return {
        data: null,
        error: new Error(
          "Database is missing the 'event_date' column on public.events. " +
          "Please run the updated migration.sql in your Supabase SQL Editor."
        )
      };
    }
    return { data: null, error };
  }
  if (!data) {
    return {
      data: null,
      error: new Error(
        "Event row could not be updated in Supabase. " +
        "This usually means the event does not exist, or the 'events_update_own' policy is blocking edits to a shared event. " +
        "Please run the updated SQL policies from migration.sql in your Supabase SQL Editor."
      )
    };
  }
  return { data, error: null };
}

async function arctimeDeleteEvent(eventId) {
  const { data, error } = await sb
    .from('events')
    .delete()
    .eq('id', eventId)
    .select();
  if (error) return { error };
  if (!data || data.length === 0) {
    return {
      error: new Error(
        "Event row could not be deleted from Supabase. " +
        "This usually means the event does not exist, or the 'events_delete_own' policy is blocking deletion of a shared event. " +
        "Please run the updated SQL policies from migration.sql in your Supabase SQL Editor."
      )
    };
  }
  return { error: null };
}

// ============================================================
// EVENT ATTENDEES
// ============================================================

async function arctimeAddAttendees(eventId, userIds) {
  const rows = userIds.map(uid => ({ event_id: eventId, user_id: uid }));
  const { data, error } = await sb
    .from('event_attendees')
    .insert(rows)
    .select();
  return { data, error };
}

async function arctimeGetAttendees(eventId) {
  const { data, error } = await sb
    .from('event_attendees')
    .select('user_id')
    .eq('event_id', eventId);
  return { data: data ? data.map(r => r.user_id) : [], error };
}

// ============================================================
// FRIEND REQUESTS
// ============================================================

async function arctimeSendFriendRequest(senderId, receiverId) {
  const { data, error } = await sb
    .from('friend_requests')
    .insert({ sender_id: senderId, receiver_id: receiverId, status: 'pending' })
    .select()
    .single();
  return { data, error };
}

async function arctimeGetFriendRequests(userId) {
  const { data, error } = await sb
    .from('friend_requests')
    .select('*')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false });
  return { data, error };
}

async function arctimeAcceptFriendRequest(requestId) {
  // Get the request first to know sender/receiver
  const { data: req, error: getError } = await sb
    .from('friend_requests')
    .select('*')
    .eq('id', requestId)
    .single();
  if (getError) return { error: getError };

  // Update status to accepted
  const { error: updateError } = await sb
    .from('friend_requests')
    .update({ status: 'accepted' })
    .eq('id', requestId);
  if (updateError) return { error: updateError };

  // Create friendship row (user_id_1 < user_id_2)
  const id1 = req.sender_id < req.receiver_id ? req.sender_id : req.receiver_id;
  const id2 = req.sender_id < req.receiver_id ? req.receiver_id : req.sender_id;
  const { error: friendError } = await sb
    .from('friendships')
    .insert({ user_id_1: id1, user_id_2: id2 });
  if (friendError) return { error: friendError };

  return { data: req };
}

async function arctimeDeclineFriendRequest(requestId) {
  const { data, error } = await sb
    .from('friend_requests')
    .delete()
    .eq('id', requestId)
    .select();
  if (error) return { error };
  if (!data || data.length === 0) {
    return {
      error: new Error(
        "Friend request could not be deleted/declined from Supabase. " +
        "This usually means the request does not exist, or the 'friend_requests_delete' policy is missing or blocking the delete. " +
        "Please run the SQL policies from migration.sql in your Supabase SQL Editor."
      )
    };
  }
  return { error: null };
}

async function arctimeCancelFriendRequest(requestId) {
  const { data, error } = await sb
    .from('friend_requests')
    .delete()
    .eq('id', requestId)
    .select();
  if (error) return { error };
  if (!data || data.length === 0) {
    return {
      error: new Error(
        "Friend request could not be deleted/cancelled from Supabase. " +
        "This usually means the request does not exist, or the 'friend_requests_delete' policy is missing or blocking the delete. " +
        "Please run the SQL policies from migration.sql in your Supabase SQL Editor."
      )
    };
  }
  return { error: null };
}

// ============================================================
// FRIENDSHIPS
// ============================================================

async function arctimeRemoveFriend(userId, friendId) {
  const id1 = userId < friendId ? userId : friendId;
  const id2 = userId < friendId ? friendId : userId;
  
  // 1. Delete friendship row and check if it actually deleted a row (RLS policy check)
  const { data, error: friendshipError } = await sb
    .from('friendships')
    .delete()
    .eq('user_id_1', id1)
    .eq('user_id_2', id2)
    .select();
  
  if (friendshipError) return { error: friendshipError };
  if (!data || data.length === 0) {
    return {
      error: new Error(
        "Friendship row could not be deleted from Supabase. " +
        "This usually means the 'friendships_delete' policy is missing or blocking the delete. " +
        "Please ensure you run all SQL policies in migration.sql in your Supabase SQL Editor."
      )
    };
  }

  // 2. Delete corresponding friend requests in both directions so they can add each other later
  const { error: reqError1 } = await sb
    .from('friend_requests')
    .delete()
    .eq('sender_id', userId)
    .eq('receiver_id', friendId);
  if (reqError1) return { error: reqError1 };

  const { error: reqError2 } = await sb
    .from('friend_requests')
    .delete()
    .eq('sender_id', friendId)
    .eq('receiver_id', userId);
  if (reqError2) return { error: reqError2 };

  return { error: null };
}

async function arctimeGetFriends(userId) {
  let { data, error } = await sb
    .from('friendships')
    .select(`
      user_id_1, user_id_2,
      profile1:profiles!friendships_user_id_1_fkey(id, username, display_name, avatar_url, premium_until, privacy_level, is_admin),
      profile2:profiles!friendships_user_id_2_fkey(id, username, display_name, avatar_url, premium_until, privacy_level, is_admin)
    `)
    .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);

  // Graceful fallback if premium-migration.sql or admin-launch-migration.sql hasn't been applied yet
  if (error && /premium_until|privacy_level|is_admin/i.test(error.message || '')) {
    const fallback = await sb
      .from('friendships')
      .select(`
        user_id_1, user_id_2,
        profile1:profiles!friendships_user_id_1_fkey(id, username, display_name, avatar_url),
        profile2:profiles!friendships_user_id_2_fkey(id, username, display_name, avatar_url)
      `)
      .or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) return { data: null, error };

  // Flatten into a list of friend profiles
  const friends = data.map(row => {
    const friend = row.user_id_1 === userId ? row.profile2 : row.profile1;
    return friend;
  });
  return { data: friends, error: null };
}

// ============================================================
// DIRECT MESSAGES
// ============================================================

async function arctimeGetRecentMessages(userId, limit = 500) {
  const { data, error } = await sb
    .from('messages')
    .select('id, sender_id, recipient_id, content, created_at')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  return { data, error };
}

async function arctimeGetMessagesBetween(userId, friendId, offset = 0, limit = 50) {
  const { data, error } = await sb
    .from('messages')
    .select('id, sender_id, recipient_id, content, created_at')
    .or(`and(sender_id.eq.${userId},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${userId})`)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  return { data: data ? data.reverse() : data, error };
}

async function arctimeSendMessage(senderId, recipientId, content) {
  const { data, error } = await sb
    .from('messages')
    .insert({ sender_id: senderId, recipient_id: recipientId, content })
    .select('id, sender_id, recipient_id, content, created_at')
    .single();
  return { data, error };
}

// ============================================================
// PREMIUM SUBSCRIPTIONS (£5/month GBP — Preview & Stripe-ready)
// ============================================================

function isMissingPremiumSchemaError(error) {
  const msg = error?.message || '';
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    error?.code === 'PGRST202' ||
    /subscriptions|group_chats|group_messages|event_periods|activate_preview_premium/i.test(msg)
  );
}

async function arctimeGetMySubscription(userId) {
  const { data, error } = await sb
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error && isMissingPremiumSchemaError(error)) {
    return { data: null, error: null, schemaMissing: true };
  }
  return { data, error };
}

async function arctimeStartPremiumCheckout(returnUrl) {
  if (ARCTIME_BILLING_MODE === 'stripe') {
    const { data, error } = await sb.functions.invoke('create-checkout-session', {
      body: { returnUrl: returnUrl || (window.location.origin + window.location.pathname) }
    });
    return { data, error, mode: 'stripe' };
  }

  const { data, error } = await sb.rpc('activate_preview_premium');
  if (error && isMissingPremiumSchemaError(error)) {
    return {
      data: null,
      error: new Error('Premium tables are not installed yet. Please run premium-migration.sql in your Supabase SQL Editor.'),
      mode: 'preview'
    };
  }
  return { data, error, mode: 'preview' };
}

async function arctimeCancelPremiumSubscription(returnUrl) {
  if (ARCTIME_BILLING_MODE === 'stripe') {
    const { data, error } = await sb.functions.invoke('create-portal-session', {
      body: { returnUrl: returnUrl || (window.location.origin + window.location.pathname) }
    });
    return { data, error, mode: 'stripe' };
  }

  const { data, error } = await sb.rpc('cancel_preview_premium');
  return { data, error, mode: 'preview' };
}

async function arctimeExpirePreviewPremium() {
  const { data, error } = await sb.rpc('expire_preview_premium');
  return { data, error };
}

async function arctimeAdminSetComplimentaryPremium(targetUsername, enablePremium = true) {
  const cleanUsername = String(targetUsername || '').trim().toLowerCase().replace(/^@+/, '');
  const { data, error } = await sb.rpc('admin_set_complimentary_premium', {
    target_username: cleanUsername,
    enable_premium: Boolean(enablePremium)
  });
  return { data, error };
}

async function arctimeAdminListComplimentaryUsers() {
  const { data, error } = await sb.rpc('admin_list_complimentary_users');
  return { data: data || [], error };
}

// ============================================================
// PREMIUM BLOCKED-TIME SUB-PERIODS
// ============================================================

async function arctimeGetEventPeriods(eventIds) {
  if (!Array.isArray(eventIds) || eventIds.length === 0) {
    return { data: [], error: null };
  }
  const { data, error } = await sb
    .from('event_periods')
    .select('id, event_id, user_id, title, start_time, end_time, sort_order')
    .in('event_id', eventIds)
    .order('sort_order')
    .order('start_time');
  if (error && isMissingPremiumSchemaError(error)) {
    return { data: [], error: null, schemaMissing: true };
  }
  return { data: data || [], error };
}

async function arctimeReplaceEventPeriods(eventId, userId, periods) {
  const { error: deleteError } = await sb
    .from('event_periods')
    .delete()
    .eq('event_id', eventId);
  if (deleteError) {
    if (isMissingPremiumSchemaError(deleteError)) {
      return {
        data: null,
        error: new Error('Premium period storage is not installed yet. Please run premium-migration.sql in your Supabase SQL Editor.')
      };
    }
    return { data: null, error: deleteError };
  }

  if (!Array.isArray(periods) || periods.length === 0) {
    return { data: [], error: null };
  }

  const rows = periods.map((p, idx) => ({
    event_id: eventId,
    user_id: userId,
    title: p.title,
    start_time: p.start_time,
    end_time: p.end_time,
    sort_order: p.sort_order ?? idx
  }));

  const { data, error } = await sb
    .from('event_periods')
    .insert(rows)
    .select('id, event_id, user_id, title, start_time, end_time, sort_order');
  return { data: data || [], error };
}

// ============================================================
// PREMIUM GROUP CHATS (Premium-to-Premium only)
// ============================================================

async function arctimeGetGroupChats() {
  const { data, error } = await sb
    .from('group_chats')
    .select(`
      id, name, created_by, created_at,
      members:group_chat_members(
        user_id, role, joined_at,
        profile:profiles(id, username, display_name, avatar_url, premium_until)
      )
    `)
    .order('created_at', { ascending: false });
  if (error && isMissingPremiumSchemaError(error)) {
    return { data: [], error: null, schemaMissing: true };
  }
  return { data: data || [], error };
}

async function arctimeCreateGroupChat(name, creatorId, memberUserIds) {
  const { data: group, error: groupError } = await sb
    .from('group_chats')
    .insert({ name: name.trim(), created_by: creatorId })
    .select('id, name, created_by, created_at')
    .single();
  if (groupError) return { data: null, error: groupError };

  // Insert creator as owner first so RLS allows adding Premium friends next
  const { error: ownerError } = await sb
    .from('group_chat_members')
    .insert({ group_id: group.id, user_id: creatorId, role: 'owner' });
  if (ownerError) return { data: null, error: ownerError };

  const uniqueFriends = [...new Set((memberUserIds || []).filter(id => id && id !== creatorId))];
  if (uniqueFriends.length > 0) {
    const memberRows = uniqueFriends.map(uid => ({
      group_id: group.id,
      user_id: uid,
      role: 'member'
    }));
    const { error: membersError } = await sb
      .from('group_chat_members')
      .insert(memberRows);
    if (membersError) {
      return {
        data: group,
        error: new Error('Group created, but one or more selected friends could not be added (all members must have active ArcTime Premium).')
      };
    }
  }

  return { data: group, error: null };
}

async function arctimeAddGroupChatMember(groupId, userId) {
  const { data, error } = await sb
    .from('group_chat_members')
    .insert({ group_id: groupId, user_id: userId, role: 'member' })
    .select('group_id, user_id, role')
    .single();
  return { data, error };
}

async function arctimeLeaveGroupChat(groupId, userId) {
  const { error } = await sb
    .from('group_chat_members')
    .delete()
    .eq('group_id', groupId)
    .eq('user_id', userId);
  return { error };
}

async function arctimeDeleteGroupChat(groupId) {
  const { data, error } = await sb
    .from('group_chats')
    .delete()
    .eq('id', groupId)
    .select('id');
  if (error) return { error };
  if (!data || data.length === 0) {
    return {
      error: new Error(
        'Group chat could not be deleted. Only the group creator with active ArcTime Premium can delete a group chat.'
      )
    };
  }
  return { error: null };
}

async function arctimeGetGroupMessages(groupId, offset = 0, limit = 50) {
  const { data, error } = await sb
    .from('group_messages')
    .select('id, group_id, sender_id, content, created_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  return { data: data ? data.reverse() : data, error };
}

async function arctimeGetRecentGroupMessages(groupIds, limit = 300) {
  if (!Array.isArray(groupIds) || groupIds.length === 0) {
    return { data: [], error: null };
  }
  const { data, error } = await sb
    .from('group_messages')
    .select('id, group_id, sender_id, content, created_at')
    .in('group_id', groupIds)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);
  if (error && isMissingPremiumSchemaError(error)) {
    return { data: [], error: null };
  }
  return { data: data || [], error };
}

async function arctimeSendGroupMessage(groupId, senderId, content) {
  const { data, error } = await sb
    .from('group_messages')
    .insert({ group_id: groupId, sender_id: senderId, content })
    .select('id, group_id, sender_id, content, created_at')
    .single();
  return { data, error };
}

// ============================================================
// REALTIME SUBSCRIPTIONS
// ============================================================

function arctimeSubscribeEvents(channelName, callback) {
  return sb
    .channel(channelName)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'events' },
      (payload) => callback(payload)
    )
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'event_periods' },
      (payload) => callback(payload)
    )
    .subscribe();
}

function arctimeSubscribeFriendRequests(userId, callback) {
  return sb
    .channel('friend-requests')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'friend_requests', filter: `receiver_id=eq.${userId}` },
      (payload) => callback(payload)
    )
    .subscribe();
}

function arctimeSubscribeMessages(callback) {
  return sb
    .channel('direct-messages')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => callback(payload)
    )
    .subscribe();
}

function arctimeSubscribeGroupMessages(callback, onGroupChange) {
  const channel = sb
    .channel('group-messages')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'group_messages' },
      (payload) => callback(payload)
    );
  if (typeof onGroupChange === 'function') {
    channel.on('postgres_changes',
      { event: '*', schema: 'public', table: 'group_chats' },
      (payload) => onGroupChange(payload)
    );
  }
  return channel.subscribe();
}

function arctimeSubscribeSubscription(userId, callback) {
  return sb
    .channel(`subscription-${userId}`)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'subscriptions', filter: `user_id=eq.${userId}` },
      (payload) => callback(payload)
    )
    .subscribe();
}

function arctimeUnsubscribe(channel) {
  if (channel) sb.removeChannel(channel);
}

// ============================================================
// ADMIN ACCOUNT MANAGEMENT (Edge Function: admin-manage-users)
// ============================================================

async function arctimeAdminManageUsersCall(body) {
  try {
    const { data, error } = await sb.functions.invoke('admin-manage-users', { body });
    if (error) {
      let msg = error.message || 'Admin request failed.';
      if (error.context && typeof error.context.json === 'function') {
        const errBody = await error.context.json().catch(() => null);
        if (errBody?.error) msg = errBody.error;
      }
      return { data: null, error: { message: msg } };
    }
    if (data?.error) {
      return { data: null, error: { message: data.error } };
    }
    return { data, error: null };
  } catch (err) {
    return { data: null, error: { message: err?.message || 'Admin request failed.' } };
  }
}

async function arctimeAdminListUsers() {
  return arctimeAdminManageUsersCall({ action: 'list' });
}

async function arctimeAdminDeleteUser(targetUserId) {
  return arctimeAdminManageUsersCall({ action: 'delete', targetUserId });
}

async function arctimeAdminConfirmUserEmail(targetUserId) {
  return arctimeAdminManageUsersCall({ action: 'confirm_email', targetUserId });
}

async function arctimeAdminToggleUserPremium(targetUserId, enable) {
  return arctimeAdminManageUsersCall({ action: 'set_premium', targetUserId, enable: Boolean(enable) });
}
