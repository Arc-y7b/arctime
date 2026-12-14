import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { validateSignupEmailFormat, isEmailNotConfirmedError } from '../email-validation.js';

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
      },
      resend(payload) {
        calls.push({ method: 'resend', payload });
        return Promise.resolve(responses.shift());
      }
    },
    functions: {
      invoke(name, opts) {
        calls.push({ method: 'functions.invoke', name, opts });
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

test('validateSignupEmailFormat accepts real emails and rejects fake, disposable, malformed, and typo domains', () => {
  // Real email addresses pass
  const okGmail = validateSignupEmailFormat('  Aarav@Gmail.com  ');
  assert.equal(okGmail.valid, true);
  assert.equal(okGmail.email, 'aarav@gmail.com');
  assert.equal(okGmail.domain, 'gmail.com');

  const okSchool = validateSignupEmailFormat('student@school.ac.uk');
  assert.equal(okSchool.valid, true);

  // Placeholder / fake domains rejected
  for (const fake of ['bob@example.com', 'someone@fake.com', 'a@test.com', 'x@abc.com', 'user@site.invalid']) {
    const res = validateSignupEmailFormat(fake);
    assert.equal(res.valid, false, `${fake} should be rejected`);
  }

  // Disposable / burner email domains rejected
  for (const burner of ['anon@mailinator.com', 'tmp@10minutemail.com', 'sub@sub.yopmail.com']) {
    const res = validateSignupEmailFormat(burner);
    assert.equal(res.valid, false, `${burner} should be rejected`);
    assert.match(res.reason, /disposable/i);
  }

  // Common provider typos suggest the correction
  const typo = validateSignupEmailFormat('alex@gmial.com');
  assert.equal(typo.valid, false);
  assert.equal(typo.suggestion, 'alex@gmail.com');
  assert.match(typo.reason, /alex@gmail\.com/);

  // Malformed addresses rejected
  for (const bad of ['', 'notanemail', 'a@b', 'a..b@gmail.com', '.a@gmail.com', 'a b@gmail.com']) {
    assert.equal(validateSignupEmailFormat(bad).valid, false, `${bad} should be rejected`);
  }

  assert.equal(isEmailNotConfirmedError({ message: 'Email not confirmed' }), true);
  assert.equal(isEmailNotConfirmedError({ message: 'Invalid login credentials' }), false);
});

test('arctimeVerifyEmailDomain and arctimeResendVerificationEmail call Supabase cleanly', async () => {
  const { context, calls, responses } = await loadSupabaseAuthHelpers();
  responses.push({ data: { valid: false, reason: 'Unrecognised domain' }, error: null });
  responses.push({ data: { user: null }, error: null });

  const domainRes = await context.arctimeVerifyEmailDomain('  fake@notarealdomain.xyz  ');
  assert.equal(domainRes.error, null);
  assert.equal(domainRes.data.valid, false);
  assert.equal(calls[0].method, 'functions.invoke');
  assert.equal(calls[0].name, 'verify-email-domain');
  assert.equal(calls[0].opts.body.email, 'fake@notarealdomain.xyz');

  const resendRes = await context.arctimeResendVerificationEmail('  real@gmail.com  ');
  assert.equal(resendRes.error, undefined);
  assert.equal(calls[1].method, 'resend');
  assert.equal(calls[1].payload.type, 'signup');
  assert.equal(calls[1].payload.email, 'real@gmail.com');
  assert.equal(calls[1].payload.options.emailRedirectTo, 'https://arc-y7b.github.io/arctime/');
});

test('signup flow shows Email Not Real pop-up for fake emails and Check Your Email pop-up after real signup', async () => {
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.match(app, /validateSignupEmailFormat\(rawEmail\)/);
  assert.match(app, /await\s+arctimeVerifyEmailDomain\(email\)/);
  assert.match(app, /showInvalidEmailPopup\(/);
  assert.match(app, /title:\s*'Email Not Real'/);
  assert.match(app, /showCheckEmailPopup\(email,\s*\{\s*isLoginAttempt:\s*false\s*\}\)/);
  assert.match(app, /showCheckEmailPopup\(pendingVerificationEmail,\s*\{\s*isLoginAttempt:\s*true\s*\}\)/);
  assert.match(app, /showVerifyEmailPanel\(email,\s*\{\s*startCooldown:\s*true\s*\}\)/);
  assert.match(app, /isEmailNotConfirmedError\(error\)/);
  assert.match(app, /arctimeOnAuth\(/);
  assert.match(html, /<form id="signupForm"[^>]*novalidate/);
  assert.match(html, /id="authNoticeModal"/);
  assert.match(html, /id="verifyEmailPanel"/);
  assert.match(html, /id="resendVerificationBtn"/);
});
