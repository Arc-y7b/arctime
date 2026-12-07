import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

async function loadSupabaseEventHelpers() {
  const requests = [];
  const responses = [];
  const client = {
    from(table) {
      const request = { table, orders: [] };
      requests.push(request);
      const builder = {
        select(columns) {
          request.columns = columns;
          return this;
        },
        update(values) {
          request.action = 'update';
          request.values = values;
          return this;
        },
        delete() {
          request.action = 'delete';
          return this;
        },
        eq(column, value) {
          request.eq = [column, value];
          return this;
        },
        gte(column, value) {
          request.gte = [column, value];
          return this;
        },
        lte(column, value) {
          request.lte = [column, value];
          return this;
        },
        order(column) {
          request.orders.push(column);
          return this;
        },
        maybeSingle() {
          request.terminal = 'maybeSingle';
          return Promise.resolve(responses.shift());
        },
        then(resolve, reject) {
          return Promise.resolve(responses.shift()).then(resolve, reject);
        }
      };
      return builder;
    }
  };

  const window = { supabase: { createClient: () => client } };
  const source = await readFile(new URL('../supabase.js', import.meta.url), 'utf8');
  const context = { window };
  runInNewContext(source, context);
  return { context, requests, responses };
}

test('migration allows shared event participants and legacy friend group plans to update and delete events', async () => {
  const sql = await readFile(new URL('../migration.sql', import.meta.url), 'utf8');

  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.can_manage_event\(/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /target_event_type = 'group'/);
  assert.match(sql, /FROM public\.event_attendees ea[\s\S]*ea\.user_id = auth\.uid\(\)/);
  assert.match(sql, /NOT EXISTS\s*\([\s\S]*FROM public\.event_attendees ea[\s\S]*FROM public\.friendships f/);
  assert.match(
    sql,
    /CREATE POLICY "events_update_own" ON public\.events[\s\S]*USING \(public\.can_manage_event\(id, user_id, event_type\)\)[\s\S]*WITH CHECK \(public\.can_manage_event\(id, user_id, event_type\)\);/
  );
  assert.match(
    sql,
    /CREATE POLICY "events_delete_own" ON public\.events[\s\S]*USING \(public\.can_manage_event\(id, user_id, event_type\)\);/
  );
});

test('arctimeGetEvents loads event attendees alongside events', async () => {
  const { context, requests, responses } = await loadSupabaseEventHelpers();
  responses.push({ data: [{ id: 'ev-1', event_attendees: [{ user_id: 'friend-1' }] }], error: null });

  const result = await context.arctimeGetEvents(0, 6);

  assert.equal(result.error, null);
  assert.equal(requests[0].table, 'events');
  assert.equal(requests[0].columns, '*, event_attendees(user_id)');
  assert.deepEqual(requests[0].gte, ['day_index', 0]);
  assert.deepEqual(requests[0].lte, ['day_index', 6]);
});

test('arctimeUpdateEvent returns a clear error when RLS blocks updating a shared event', async () => {
  const { context, requests, responses } = await loadSupabaseEventHelpers();
  responses.push({ data: null, error: null });

  const result = await context.arctimeUpdateEvent('ev-shared', { title: 'Updated Plan' });

  assert.equal(result.data, null);
  assert.match(result.error.message, /events_update_own/);
  assert.equal(requests[0].action, 'update');
  assert.equal(requests[0].terminal, 'maybeSingle');
});

test('arctimeDeleteEvent succeeds when row is deleted and reports RLS error when blocked', async () => {
  const { context, responses } = await loadSupabaseEventHelpers();
  responses.push({ data: [{ id: 'ev-shared' }], error: null });
  responses.push({ data: [], error: null });

  const ok = await context.arctimeDeleteEvent('ev-shared');
  assert.equal(ok.error, null);

  const blocked = await context.arctimeDeleteEvent('ev-shared');
  assert.match(blocked.error.message, /events_delete_own/);
});

test('app.js extracts checked invitees before creating group events and maps attendees', async () => {
  const appSource = await readFile(new URL('../app.js', import.meta.url), 'utf8');

  assert.match(
    appSource,
    /const checkboxes = document\.querySelectorAll\('input\[name="invitedFriend"\]:checked'\);\s*\n\s*const invitees = Array\.from\(checkboxes\)\.map\(cb => cb\.value\);/
  );
  assert.match(appSource, /attendees:\s*Array\.isArray\(dbEvent\.event_attendees\)/);
  assert.doesNotMatch(appSource, /\bevent\.attendees\.forEach\(/);
});
