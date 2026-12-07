import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  formatDateKey,
  parseDateKey,
  addDaysToDateKey,
  getWeekdayIndexFromDateKey,
  getDateKeyForWeekDay,
  resolveEventDateKey,
  gmtEventToDisplay,
  displayDateTimeToGmt,
  isDateTimeInPast
} from '../event-dates.js';

test('date keys format, parse, and compute Monday-based weekday indices', () => {
  const date = parseDateKey('2026-12-08');
  assert.ok(date instanceof Date);
  assert.equal(formatDateKey(date), '2026-12-08');
  assert.equal(getWeekdayIndexFromDateKey('2026-12-07'), 0); // Monday
  assert.equal(getWeekdayIndexFromDateKey('2026-12-08'), 1); // Tuesday
  assert.equal(getWeekdayIndexFromDateKey('2026-12-13'), 6); // Sunday
  assert.equal(parseDateKey('2026-02-31'), null);
  assert.equal(parseDateKey('not-a-date'), null);
});

test('events stay pinned to their exact date and never match other weeks, months, or years', () => {
  const saved = displayDateTimeToGmt('2026-12-08', '10:00', 'BST');
  assert.deepEqual(saved, {
    eventDate: '2026-12-08',
    dayIndex: 1,
    timeStr: '09:00'
  });

  const display = gmtEventToDisplay(saved.eventDate, saved.dayIndex, saved.timeStr, '10:00', 'BST');
  assert.equal(display.eventDate, '2026-12-08');
  assert.equal(display.startTime, '10:00');
  assert.equal(display.endTime, '11:00');

  // Same weekday (Tuesday) in previous week, next week, next month, and next year must not match
  for (const otherTuesday of ['2026-12-01', '2026-12-15', '2027-01-05', '2027-12-07']) {
    assert.notEqual(display.eventDate, otherTuesday);
  }
});

test('BST midnight conversion rolls exact date across year boundaries cleanly', () => {
  // 2027-01-01 00:30 BST -> 2026-12-31 23:30 GMT
  const gmt = displayDateTimeToGmt('2027-01-01', '00:30', 'BST');
  assert.deepEqual(gmt, {
    eventDate: '2026-12-31',
    dayIndex: 3, // Thursday
    timeStr: '23:30'
  });

  // Round-trip back to BST -> 2027-01-01 00:30 - 01:00
  const display = gmtEventToDisplay(gmt.eventDate, gmt.dayIndex, gmt.timeStr, '24:00', 'BST');
  assert.deepEqual(display, {
    eventDate: '2027-01-01',
    dayIndex: 4, // Friday
    startTime: '00:30',
    endTime: '01:00'
  });
});

test('resolveEventDateKey uses event_date when present and derives single week date for legacy rows', () => {
  assert.equal(
    resolveEventDateKey({ event_date: '2026-12-20', day_index: 6, created_at: '2026-12-07T10:00:00Z' }),
    '2026-12-20'
  );

  // Legacy row created on Monday 2026-12-07 with day_index 1 (Tuesday) resolves only to 2026-12-08
  assert.equal(
    resolveEventDateKey({ event_date: null, day_index: 1, created_at: '2026-12-07T20:15:00Z' }),
    '2026-12-08'
  );
});

test('getDateKeyForWeekDay and addDaysToDateKey handle week transitions accurately', () => {
  const monday = parseDateKey('2026-12-28');
  assert.equal(getDateKeyForWeekDay(monday, 0), '2026-12-28');
  assert.equal(getDateKeyForWeekDay(monday, 4), '2027-01-01');
  assert.equal(addDaysToDateKey('2026-12-31', 1), '2027-01-01');
});

test('isDateTimeInPast compares exact calendar dates and times', () => {
  const now = new Date(2026, 11, 7, 15, 30, 0); // Dec 7, 2026 15:30
  assert.equal(isDateTimeInPast('2026-12-06', '23:00', now), true);
  assert.equal(isDateTimeInPast('2026-12-07', '15:00', now), true);
  assert.equal(isDateTimeInPast('2026-12-07', '16:00', now), false);
  assert.equal(isDateTimeInPast('2026-12-08', '08:00', now), false);
  assert.equal(isDateTimeInPast('2027-01-01', '00:00', now), false);
});

test('migration.sql adds and backfills event_date column on public.events', async () => {
  const sql = await readFile(new URL('../migration.sql', import.meta.url), 'utf8');
  assert.match(sql, /event_date DATE/);
  assert.match(sql, /ALTER TABLE public\.events[\s\S]*ADD COLUMN IF NOT EXISTS event_date DATE;/);
  assert.match(sql, /UPDATE public\.events[\s\S]*SET event_date =[\s\S]*WHERE event_date IS NULL;/);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS events_event_date_idx/);
});
