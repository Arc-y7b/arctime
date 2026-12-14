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
  assert.match(section, /computeQuickBusyWindow\(/, 'Busy status should block from real current time');
  assert.doesNotMatch(section, /'11:00'/, 'Busy status must not hardcode 11:00');
  assert.doesNotMatch(section, /state\.events\.push\(\{[\s\S]*u-busy-temp/, 'Busy status must not push local-only u-busy-temp events');
});

test('mobile initial setup activates the current day column and scrolls to its plan immediately', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const setupStart = source.indexOf('function setupMobileAdaptation()');
  const setupEnd = source.indexOf('// Bind click listener for mobile Floating Action Button');
  assert.ok(setupStart !== -1 && setupEnd !== -1, 'expected setupMobileAdaptation initial block');

  const initialBlock = source.slice(setupStart, setupEnd);
  assert.match(
    initialBlock,
    /mobilePresenter\.handleResize\(\);\s*updateMobileActiveDay\(\{\s*scrollToEvents:\s*true\s*\}\);\s*updateMobileFabVisibility\(\);/,
    'setupMobileAdaptation must call updateMobileActiveDay({ scrollToEvents: true }) during initial run'
  );
});

test('tapping a day header on mobile shows that day plan summary and scrolls to its events', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');

  assert.match(source, /function updateDayHeaderEventIndicators\(\)/);
  assert.match(source, /function renderMobileDayPlanBar\(activeIndex, dayEvents\)/);
  assert.match(source, /mobilePresenter\.state\.activeDayIndex = i;\s*updateMobileActiveDay\(\{\s*scrollToEvents:\s*true\s*\}\);/);
  assert.match(source, /scrollContainer\.scrollTop = Math\.max\(0, firstStartMin - 45\);/);
  assert.match(html, /id="mobileDayPlanBar"/);
  assert.match(css, /\.is-mobile \.day-header\.has-events \.day-header-dot/);
});

test('app refreshes events from Supabase when mobile tabs return to foreground or reconnect', async () => {
  const source = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(source, /async function refreshEventsFromSupabase/);
  assert.match(source, /document\.addEventListener\('visibilitychange'/);
  assert.match(source, /window\.addEventListener\('focus'/);
  assert.match(source, /window\.addEventListener\('online'/);
});

test('index.html bumps app.js and style.css cache-busting query strings for mobile clients', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=3\.21">/);
  assert.match(html, /<script src="supabase\.js\?v=3\.10"><\/script>/);
  assert.match(html, /<script type="module" src="app\.js\?v=3\.23"><\/script>/);
});

test('app defaults to GMT timezone and evaluates past-time checks and quick-busy scroll in active timezone', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

  assert.match(html, /<option value="GMT" selected>GMT \(UTC\+0\)<\/option>/);
  assert.match(app, /timezone:\s*'GMT'/);
  assert.match(app, /profile\.timezone \|\| 'GMT'/);
  assert.match(app, /isDateTimeInPast\(selectedDateKey, startTimeStr, new Date\(\), state\.timezone\)/);
  assert.match(app, /gridScroll\.scrollTop = Math\.max\(0, scrollTargetMinutes - 60\);/);
});

test('user avatar status dot updates color between online (Free) and busy (Busy)', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

  assert.match(html, /id="userStatusDot"/);
  assert.match(css, /\.status-dot\.busy\s*\{[\s\S]*background-color:\s*var\(--color-busy\);/);
  assert.match(app, /function updateUserStatusDot\(availability\)/);
  assert.match(app, /statusDot\.classList\.toggle\('busy', isBusy\)/);
  assert.match(app, /statusDot\.classList\.toggle\('online', !isBusy\)/);
});

test('friend sidebar cards enforce symmetrical height, ellipsis truncation, and valid fallback avatar', async () => {
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');

  assert.match(css, /\.friend-item\s*\{[\s\S]*min-height:\s*58px;/);
  assert.match(css, /\.friend-left\s*\{[\s\S]*flex:\s*1;[\s\S]*min-width:\s*0;/);
  assert.match(css, /\.friend-name-text\s*\{[\s\S]*text-overflow:\s*ellipsis;/);
  assert.match(css, /\.friend-checkbox-custom\s*\{[\s\S]*flex-shrink:\s*0;/);
  assert.match(app, /const DEFAULT_AVATAR_URL\s*=\s*'data:image\/svg\+xml;utf8,'/);
  assert.match(app, /corruptDefaultPrefix/);
});
