import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('quick Busy status button persists blocked slots via Supabase instead of local-only state', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const statusSectionStart = source.indexOf('const QUICK_BUSY_NOTES =');
  const statusSectionEnd = source.indexOf('// Week/Month view switcher controls');
  assert.ok(statusSectionStart !== -1 && statusSectionEnd !== -1, 'expected status button handler section');

  const section = source.slice(statusSectionStart, statusSectionEnd);
  assert.match(section, /await\s+arctimeCreateEvent\(/, 'Busy status should persist via arctimeCreateEvent');
  assert.match(section, /await\s+arctimeDeleteEvent\(/, 'Free status should delete persisted busy block via arctimeDeleteEvent');
  assert.doesNotMatch(section, /state\.events\.push\(\{[\s\S]*u-busy-temp/, 'Busy status must not push local-only u-busy-temp events');
});

test('mobile initial setup activates the current day column so events are visible immediately', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const setupStart = source.indexOf('function setupMobileAdaptation()');
  const setupEnd = source.indexOf('// Bind click listener for mobile Floating Action Button');
  assert.ok(setupStart !== -1 && setupEnd !== -1, 'expected setupMobileAdaptation initial block');

  const initialBlock = source.slice(setupStart, setupEnd);
  assert.match(
    initialBlock,
    /mobilePresenter\.handleResize\(\);\s*updateMobileActiveDay\(\);\s*updateMobileFabVisibility\(\);/,
    'setupMobileAdaptation must call updateMobileActiveDay() during initial run'
  );
});

test('app refreshes events from Supabase when mobile tabs return to foreground or reconnect', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(source, /async function refreshEventsFromSupabase/);
  assert.match(source, /document\.addEventListener\('visibilitychange'/);
  assert.match(source, /window\.addEventListener\('focus'/);
  assert.match(source, /window\.addEventListener\('online'/);
});

test('index.html bumps app.js cache-busting query string for mobile clients', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<script type="module" src="app\.js\?v=3\.12"><\/script>/);
});
