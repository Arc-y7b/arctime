/**
 * event-dates.js - Pure date key & timezone conversion helpers for ArcTime events.
 * Ensures every event is pinned to a single exact calendar date (YYYY-MM-DD)
 * instead of repeating across weeks, months, or years.
 */

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey) {
  if (typeof dateKey !== 'string') return null;
  const trimmed = dateKey.trim().slice(0, 10);
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  parsed.setHours(0, 0, 0, 0);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  return parsed;
}

export function addDaysToDateKey(dateKey, deltaDays) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return null;
  parsed.setDate(parsed.getDate() + deltaDays);
  return formatDateKey(parsed);
}

export function getWeekdayIndexFromDateKey(dateKey) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return 0;
  return (parsed.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
}

export function getDateKeyForWeekDay(weekStartDate, dayIndex) {
  const date = new Date(weekStartDate);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + dayIndex);
  return formatDateKey(date);
}

function parseTimeToMinutes(timeStr) {
  const [hours, minutes] = String(timeStr || '00:00').split(':').map(Number);
  return hours * 60 + minutes;
}

function formatMinutesToTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(1440, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Resolves a single exact YYYY-MM-DD date for a database event row.
 * Uses `event_date` when present, or deterministically derives the single
 * ISO-week date from `created_at` + `day_index` for legacy rows so they
 * never repeat across future weeks/months/years.
 */
export function resolveEventDateKey(dbEvent) {
  if (!dbEvent) return null;

  if (dbEvent.event_date) {
    const parsed = parseDateKey(String(dbEvent.event_date));
    if (parsed) return formatDateKey(parsed);
  }

  const created = dbEvent.created_at ? new Date(dbEvent.created_at) : new Date();
  const baseUtc = Number.isNaN(created.getTime()) ? new Date() : created;
  const utcDayOfWeek = (baseUtc.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const mondayUtc = new Date(
    Date.UTC(baseUtc.getUTCFullYear(), baseUtc.getUTCMonth(), baseUtc.getUTCDate() - utcDayOfWeek)
  );
  const offset = Number.isInteger(dbEvent.day_index) ? dbEvent.day_index : 0;
  mondayUtc.setUTCDate(mondayUtc.getUTCDate() + offset);

  const year = mondayUtc.getUTCFullYear();
  const month = String(mondayUtc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(mondayUtc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Converts a stored GMT event (date + start/end times) into the active display timezone.
 */
export function gmtEventToDisplay(eventDateKey, dayIndex, startTime, endTime, timezone) {
  const normalizedDate = parseDateKey(eventDateKey) ? eventDateKey.trim().slice(0, 10) : null;
  const resolvedDayIndex = normalizedDate ? getWeekdayIndexFromDateKey(normalizedDate) : dayIndex;

  if (timezone === 'GMT') {
    return {
      eventDate: normalizedDate,
      dayIndex: resolvedDayIndex,
      startTime,
      endTime
    };
  }

  const startMin = parseTimeToMinutes(startTime) + 60;
  const endMin = parseTimeToMinutes(endTime) + 60;

  if (startMin >= 1440) {
    const nextDate = normalizedDate ? addDaysToDateKey(normalizedDate, 1) : null;
    const nextDayIndex = nextDate ? getWeekdayIndexFromDateKey(nextDate) : (resolvedDayIndex + 1) % 7;
    return {
      eventDate: nextDate,
      dayIndex: nextDayIndex,
      startTime: formatMinutesToTime(startMin - 1440),
      endTime: formatMinutesToTime(Math.min(1440, endMin - 1440))
    };
  }

  return {
    eventDate: normalizedDate,
    dayIndex: resolvedDayIndex,
    startTime: formatMinutesToTime(startMin),
    endTime: formatMinutesToTime(Math.min(1440, endMin))
  };
}

/**
 * Converts a display-timezone date & start time into stored GMT date, weekday index, and time.
 */
export function displayDateTimeToGmt(eventDateKey, timeStr, timezone) {
  const parsed = parseDateKey(eventDateKey);
  if (!parsed) return null;

  const normalizedDate = formatDateKey(parsed);
  if (timezone === 'GMT') {
    return {
      eventDate: normalizedDate,
      dayIndex: getWeekdayIndexFromDateKey(normalizedDate),
      timeStr
    };
  }

  const totalMin = parseTimeToMinutes(timeStr) - 60;
  if (totalMin < 0) {
    const prevDate = addDaysToDateKey(normalizedDate, -1);
    return {
      eventDate: prevDate,
      dayIndex: getWeekdayIndexFromDateKey(prevDate),
      timeStr: formatMinutesToTime(totalMin + 1440)
    };
  }

  return {
    eventDate: normalizedDate,
    dayIndex: getWeekdayIndexFromDateKey(normalizedDate),
    timeStr: formatMinutesToTime(totalMin)
  };
}

export function isDateTimeInPast(dateKey, startTimeStr, now = new Date()) {
  const selected = parseDateKey(dateKey);
  if (!selected) return false;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (selected < todayStart) return true;
  if (selected.getTime() === todayStart.getTime()) {
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const bookingMin = parseTimeToMinutes(startTimeStr);
    return bookingMin < currentMin;
  }
  return false;
}
