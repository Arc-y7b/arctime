import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

async function loadSupabaseAuthHelpers() {
  const calls = [];
  const responses = [];
  const client = {
    auth: {
      signUp(payload) {
        calls.push({ method: 'signUp', payload });
        return Promise.resolve(responses.shift());
      },
      signInWithPassword(payload) {
        calls.push({ method: 'signInWithPassword', payload });
        return Promise.resolve(responses.shift());
      }
    },
    from(table) {
      const request = { table };
      calls.push(request);
      return {
        select(columns) {
          request.columns = columns;
          return this;
        },
        eq(column, value) {
          request.eq = [column, value];
          return this;
        },
        maybeSingle() {
          request.terminal = 'maybeSingle';
          return Promise.resolve(responses.shift());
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
  return { context, calls, responses };
}

test('signup trigger scripts never mutate auth.users and guard profile inserts', async () => {
  for (const filename of ['../migration.sql', '../create-profile-trigger.sql']) {
    const sql = await readFile(new URL(filename, import.meta.url), 'utf8');
    assert.doesNotMatch(sql, /\bUPDATE\s+auth\.users\b/i, `${filename} must not update auth.users inside AFTER INSERT trigger`);
    assert.doesNotMatch(sql, /\bconfirmed_at\s*=/, `${filename} must not assign generated column confirmed_at`);
    assert.match(sql, /WHEN\s+unique_violation\s+THEN/);
    assert.match(sql, /WHEN\s+OTHERS\s+THEN/);
    assert.match(sql, /ON\s+CONFLICT\s*\(id\)\s*DO\s+NOTHING/);
    assert.match(sql, /DROP\s+TRIGGER\s+IF\s+EXISTS\s+on_auth_user_created\s+ON\s+auth\.users;/);
  }
});

test('arctimeSignUp trims email and normalizes profile metadata', async () => {
  const { context, calls, responses } = await loadSupabaseAuthHelpers();
  responses.push({ data: { session: { access_token: 'tok' } }, error: null });

  const result = await context.arctimeSignUp('  friend@example.com  ', 'secret123', '  Arc  ', '  @@ArcAlt  ');

  assert.equal(result.error, undefined);
  assert.equal(calls[0].method, 'signUp');
  assert.equal(calls[0].payload.email, 'friend@example.com');
  assert.equal(calls[0].payload.options.data.display_name, 'Arc');
  assert.equal(calls[0].payload.options.data.username, 'arcalt');
});

test('arctimeGetProfile uses maybeSingle so missing profiles do not error', async () => {
  const { context, calls, responses } = await loadSupabaseAuthHelpers();
  responses.push({ data: null, error: null });

  const result = await context.arctimeGetProfile('user-123');

  assert.equal(result.data, null);
  assert.equal(result.error, null);
  assert.equal(calls[0].table, 'profiles');
  assert.deepEqual(calls[0].eq, ['id', 'user-123']);
  assert.equal(calls[0].terminal, 'maybeSingle');
});
