import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import {
  PREMIUM_PRICE_GBP_PENCE,
  formatGbpPrice,
  isSubscriptionActive,
  isComplimentarySubscription,
  isProfilePremium,
  canViewEventPeriods,
  partitionFriendsByPremium,
  validateEventPeriods,
  convertPeriodsToDisplay,
  convertPeriodsToGmt,
  findActivePeriod
} from '../premium.js';
import { MobileCalendarState } from '../mobile.js';

test('Premium pricing and active subscription checks work as expected', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  assert.equal(PREMIUM_PRICE_GBP_PENCE, 500);
  assert.equal(formatGbpPrice(500), '£5');
  assert.equal(formatGbpPrice(499), '£4.99');

  assert.equal(
    isSubscriptionActive({ status: 'active', current_period_end: '2027-01-13T12:00:00Z' }, now),
    true
  );
  assert.equal(
    isSubscriptionActive({ status: 'active', current_period_end: '2026-12-13T11:59:00Z' }, now),
    false
  );
  assert.equal(
    isSubscriptionActive({ status: 'expired', current_period_end: '2027-01-13T12:00:00Z' }, now),
    false
  );

  assert.equal(isProfilePremium({ premium_until: '2027-01-13T12:00:00Z' }, now), true);
  assert.equal(isProfilePremium({ premium_until: '2026-12-01T00:00:00Z' }, now), false);
  assert.equal(isProfilePremium({ premium_until: null }, now), false);
  assert.equal(isProfilePremium({ is_admin: true, premium_until: null }, now), true);

  assert.equal(
    isComplimentarySubscription({ provider: 'complimentary', status: 'active', current_period_end: '2099-12-31T23:59:59Z' }, now),
    true
  );
  assert.equal(
    isComplimentarySubscription({ provider: 'stripe', status: 'active', current_period_end: '2027-01-13T12:00:00Z' }, now),
    false
  );
});

test('canViewEventPeriods enforces strict Premium-to-Premium visibility and respects Private privacy', () => {
  // Premium friend viewing Premium owner on Free/Busy -> allowed
  assert.equal(
    canViewEventPeriods({
      viewerIsPremium: true,
      ownerIsPremium: true,
      isOwner: false,
      ownerPrivacyLevel: 'freebusy'
    }),
    true
  );

  // Non-premium friend viewing Premium owner -> blocked
  assert.equal(
    canViewEventPeriods({
      viewerIsPremium: false,
      ownerIsPremium: true,
      isOwner: false,
      ownerPrivacyLevel: 'full'
    }),
    false
  );

  // Premium friend viewing non-premium (expired) owner -> blocked
  assert.equal(
    canViewEventPeriods({
      viewerIsPremium: true,
      ownerIsPremium: false,
      isOwner: false,
      ownerPrivacyLevel: 'full'
    }),
    false
  );

  // Premium friend viewing Premium owner set to Private -> blocked
  assert.equal(
    canViewEventPeriods({
      viewerIsPremium: true,
      ownerIsPremium: true,
      isOwner: false,
      ownerPrivacyLevel: 'private'
    }),
    false
  );

  // Premium owner viewing their own periods even on Private -> allowed
  assert.equal(
    canViewEventPeriods({
      viewerIsPremium: true,
      ownerIsPremium: true,
      isOwner: true,
      ownerPrivacyLevel: 'private'
    }),
    true
  );
});

test('partitionFriendsByPremium separates eligible Premium friends from non-Premium friends', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const friends = [
    { id: 'f1', username: 'alice', premium_until: '2027-01-13T12:00:00Z' },
    { id: 'f2', username: 'bob', premium_until: null },
    { id: 'f3', username: 'charlie', premium_until: '2026-11-01T00:00:00Z' }
  ];

  const { premiumFriends, nonPremiumFriends } = partitionFriendsByPremium(friends, now);
  assert.deepEqual(premiumFriends.map(f => f.id), ['f1']);
  assert.deepEqual(nonPremiumFriends.map(f => f.id), ['f2', 'f3']);
});

test('validateEventPeriods validates bounds, orders chronologically, and converts BST/GMT cleanly', () => {
  const valid = validateEventPeriods(
    [
      { title: 'Physics', startTime: '09:25', endTime: '10:25' },
      { title: 'Maths', startTime: '08:25', endTime: '09:25' }
    ],
    '08:25',
    '15:25'
  );
  assert.equal(valid.valid, true);
  assert.deepEqual(
    valid.periods.map(p => `${p.title} ${p.startTime}-${p.endTime}`),
    ['Maths 08:25-09:25', 'Physics 09:25-10:25']
  );

  const outOfBounds = validateEventPeriods(
    [{ title: 'After School Club', startTime: '15:00', endTime: '16:30' }],
    '08:25',
    '15:25'
  );
  assert.equal(outOfBounds.valid, false);
  assert.match(outOfBounds.errors[0], /must stay inside/);

  const gmt = convertPeriodsToGmt(valid.periods, 'BST');
  assert.deepEqual(gmt.map(p => `${p.start_time}-${p.end_time}`), ['07:25-08:25', '08:25-09:25']);

  const backToBst = convertPeriodsToDisplay(gmt, 'BST');
  assert.deepEqual(backToBst.map(p => `${p.startTime}-${p.endTime}`), ['08:25-09:25', '09:25-10:25']);

  const active = findActivePeriod(backToBst, new Date(2026, 11, 13, 9, 45));
  assert.equal(active?.title, 'Physics');
});

test('premium-migration.sql enforces server-side Premium-to-Premium RLS and protects premium_until', async () => {
  const sql = await readFile(new URL('../premium-migration.sql', import.meta.url), 'utf8');

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.subscriptions/);
  assert.match(sql, /price_gbp_pence INTEGER NOT NULL DEFAULT 500/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.protect_profile_premium_fields\(\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_user_premium\(target_user_id UUID\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.group_chats/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.group_chat_members/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.group_messages/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.event_periods/);

  // Group chat member insert must enforce BOTH inviter AND invited member are Premium
  assert.match(
    sql,
    /CREATE POLICY "group_chat_members_insert_premium_only"[\s\S]*public\.is_user_premium\(auth\.uid\(\)\)[\s\S]*public\.is_user_premium\(user_id\)/
  );
  // Event periods select must enforce BOTH viewer AND owner are Premium and privacy != private
  assert.match(
    sql,
    /CREATE POLICY "event_periods_select_premium_only"[\s\S]*public\.is_user_premium\(auth\.uid\(\)\)[\s\S]*public\.is_user_premium\(user_id\)[\s\S]*<> 'private'/
  );
});

test('supabase.js Premium checkout invokes Stripe Edge Function and period replacement works', async () => {
  const calls = [];
  const client = {
    functions: {
      invoke(name, opts) {
        calls.push({ type: 'function', name, opts });
        return Promise.resolve({
          data: { url: 'https://checkout.stripe.com/c/pay/cs_test_123', sessionId: 'cs_test_123' },
          error: null
        });
      }
    },
    from(table) {
      const req = { type: 'from', table };
      calls.push(req);
      return {
        delete() { req.action = 'delete'; return this; },
        insert(rows) { req.action = 'insert'; req.rows = rows; return this; },
        select(cols) { req.cols = cols; return this; },
        eq(col, val) { req.eq = [col, val]; return Promise.resolve({ error: null }); },
        then(resolve, reject) {
          return Promise.resolve({ data: req.rows || [], error: null }).then(resolve, reject);
        }
      };
    }
  };

  const window = {
    location: { origin: 'https://arc-y7b.github.io', pathname: '/arctime/' },
    supabase: { createClient: () => client }
  };
  const source = await readFile(new URL('../supabase.js', import.meta.url), 'utf8');
  const context = { window };
  runInNewContext(source, context);

  assert.equal(context.arctimeGetBillingMode(), 'stripe');
  const checkoutRes = await context.arctimeStartPremiumCheckout();
  assert.equal(checkoutRes.mode, 'stripe');
  assert.match(checkoutRes.data.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(calls[0].type, 'function');
  assert.equal(calls[0].name, 'create-checkout-session');

  const periodsRes = await context.arctimeReplaceEventPeriods('ev-1', 'u-1', [
    { title: 'Maths', start_time: '07:25', end_time: '08:25', sort_order: 0 }
  ]);
  assert.equal(periodsRes.error, null);
  assert.equal(calls[1].action, 'delete');
  assert.equal(calls[2].action, 'insert');
  assert.equal(calls[2].rows[0].title, 'Maths');
});

test('MobileCalendarState accepts the dedicated premium tab', () => {
  const mobileState = new MobileCalendarState(new Date(2026, 11, 13));
  mobileState.switchTab('premium');
  assert.equal(mobileState.activeTab, 'premium');
});

test('admin-launch-migration.sql drops preview RPCs, protects is_admin, and grants arc_y7b & archub complimentary Premium', async () => {
  const sql = await readFile(new URL('../admin-launch-migration.sql', import.meta.url), 'utf8');

  assert.match(sql, /ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /NEW\.is_admin IS DISTINCT FROM OLD\.is_admin/);
  assert.match(sql, /CHECK \(provider IN \('preview', 'stripe', 'complimentary'\)\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_user_admin\(target_user_id UUID\)/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.admin_set_complimentary_premium\(/);
  assert.match(sql, /#variable_conflict use_column/);
  assert.match(sql, /ON CONFLICT ON CONSTRAINT subscriptions_pkey DO UPDATE SET/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.activate_preview_premium\(\);/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.cancel_preview_premium\(\);/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.expire_preview_premium\(\);/);
  assert.match(sql, /thisisaarav006@gmail\.com/);
  assert.match(sql, /'archub'/);
});

test('arctimeAdminSetComplimentaryPremium normalizes handle and calls admin RPC', async () => {
  const rpcCalls = [];
  const client = {
    rpc(name, params) {
      rpcCalls.push({ name, params });
      return Promise.resolve({ data: [{ username: 'archub', provider: 'complimentary', status: 'active' }], error: null });
    }
  };
  const window = { supabase: { createClient: () => client } };
  const source = await readFile(new URL('../supabase.js', import.meta.url), 'utf8');
  const context = { window };
  runInNewContext(source, context);

  const res = await context.arctimeAdminSetComplimentaryPremium('  @Archub  ', true);
  assert.equal(res.error, null);
  assert.equal(rpcCalls[0].name, 'admin_set_complimentary_premium');
  assert.equal(rpcCalls[0].params.target_username, 'archub');
  assert.equal(rpcCalls[0].params.enable_premium, true);
});

test('arctimeDeleteGroupChat deletes owned group chats and returns a clear error if blocked by RLS', async () => {
  const responses = [
    { data: [{ id: 'grp-1' }], error: null },
    { data: [], error: null }
  ];
  const client = {
    from(table) {
      assert.equal(table, 'group_chats');
      return {
        delete() { return this; },
        eq() { return this; },
        select() { return Promise.resolve(responses.shift()); }
      };
    }
  };
  const window = { supabase: { createClient: () => client } };
  const source = await readFile(new URL('../supabase.js', import.meta.url), 'utf8');
  const context = { window };
  runInNewContext(source, context);

  const ok = await context.arctimeDeleteGroupChat('grp-1');
  assert.equal(ok.error, null);

  const blocked = await context.arctimeDeleteGroupChat('grp-2');
  assert.match(blocked.error.message, /Only the group creator with active ArcTime Premium/);
});
