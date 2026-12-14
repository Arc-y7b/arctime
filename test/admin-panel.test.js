import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

async function loadSupabaseAdminHelpers() {
  const calls = [];
  const responses = [];
  const client = {
    functions: {
      invoke(name, opts) {
        calls.push({ name, opts });
        return Promise.resolve(responses.shift());
      }
    }
  };
  const window = {
    location: { origin: 'https://arc-y7b.github.io', pathname: '/arctime/' },
    supabase: { createClient: () => client }
  };
  const source = await readFile(new URL('../supabase.js', import.meta.url), 'utf8');
  const context = { window };
  runInNewContext(source, context);
  return { context, calls, responses };
}

test('supabase.js Admin account helpers invoke admin-manage-users with exact action payloads', async () => {
  const { context, calls, responses } = await loadSupabaseAdminHelpers();
  responses.push({ data: { accounts: [{ id: 'u-1', username: 'arc_y7b', is_admin: true }] }, error: null });
  responses.push({ data: { confirmed: true, targetUserId: 'u-2' }, error: null });
  responses.push({ data: { updated: true, targetUserId: 'u-2', enable: true }, error: null });
  responses.push({ data: { deleted: true, targetUserId: 'u-2' }, error: null });

  const listRes = await context.arctimeAdminListUsers();
  assert.equal(listRes.error, null);
  assert.equal(listRes.data.accounts.length, 1);
  assert.equal(calls[0].name, 'admin-manage-users');
  assert.equal(calls[0].opts.body.action, 'list');

  const confirmRes = await context.arctimeAdminConfirmUserEmail('u-2');
  assert.equal(confirmRes.error, null);
  assert.equal(calls[1].opts.body.action, 'confirm_email');
  assert.equal(calls[1].opts.body.targetUserId, 'u-2');

  const premRes = await context.arctimeAdminToggleUserPremium('u-2', true);
  assert.equal(premRes.error, null);
  assert.equal(calls[2].opts.body.action, 'set_premium');
  assert.equal(calls[2].opts.body.enable, true);

  const delRes = await context.arctimeAdminDeleteUser('u-2');
  assert.equal(delRes.error, null);
  assert.equal(calls[3].opts.body.action, 'delete');
  assert.equal(calls[3].opts.body.targetUserId, 'u-2');
});

test('admin-manage-users Edge Function enforces is_admin and protects admin accounts from deletion', async () => {
  const fnSource = await readFile(
    new URL('../supabase/functions/admin-manage-users/index.ts', import.meta.url),
    'utf8'
  );

  assert.match(fnSource, /if\s*\(callerProfileErr\s*\|\|\s*!callerProfile\?\.is_admin\)/);
  assert.match(fnSource, /status\s*=\s*403|403\)/);
  assert.match(fnSource, /targetUserId === caller\.id/);
  assert.match(fnSource, /targetProfile\?\.is_admin/);
  assert.match(fnSource, /adminClient\.auth\.admin\.deleteUser\(targetUserId\)/);
  assert.match(fnSource, /adminClient\.auth\.admin\.updateUserById/);
});

test('Settings drawer includes dedicated Admin Panel tab gated strictly by state.isAdmin', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

  assert.match(html, /id="settingsAdminTabs"/);
  assert.match(html, /id="settingsTabAdminBtn"/);
  assert.match(html, /id="settingsAdminSection"/);
  assert.match(html, /id="adminUsersList"/);
  assert.match(html, /id="adminUserSearchInput"/);
  assert.match(app, /function syncSettingsAdminVisibility\(\)/);
  assert.match(app, /adminTabs\.style\.display = state\.isAdmin \? 'flex' : 'none';/);
  assert.match(app, /function switchSettingsTab\(tab\)/);
  assert.match(app, /async function loadAdminUsers\(\)/);
  assert.match(app, /await arctimeAdminDeleteUser\(acc\.id\)/);
});
