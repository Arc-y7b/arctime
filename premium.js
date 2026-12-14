/**
 * premium.js - Pure domain helpers for ArcTime Premium (£5/month),
 * Premium-only group chats, and blocked-time period schedules.
 */

export const PREMIUM_PRICE_GBP_PENCE = 500;
export const PREMIUM_CURRENCY = 'GBP';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function formatGbpPrice(pence = PREMIUM_PRICE_GBP_PENCE) {
  const pounds = Number(pence) / 100;
  if (!Number.isFinite(pounds)) return '£5.00';
  return Number.isInteger(pounds) ? `£${pounds}` : `£${pounds.toFixed(2)}`;
}

export function isSubscriptionActive(subscription, now = new Date()) {
  if (!subscription || subscription.status !== 'active') return false;
  const endMs = Date.parse(subscription.current_period_end || '');
  return Number.isFinite(endMs) && endMs > now.getTime();
}

export function isComplimentarySubscription(subscription, now = new Date()) {
  return Boolean(
    subscription &&
    subscription.provider === 'complimentary' &&
    isSubscriptionActive(subscription, now)
  );
}

export function isProfilePremium(profile, now = new Date()) {
  if (!profile) return false;
  if (profile.is_admin === true) return true;
  if (profile.isPremium === true && !profile.premium_until) return true;
  const untilMs = Date.parse(profile.premium_until || '');
  return Number.isFinite(untilMs) && untilMs > now.getTime();
}

/**
 * Premium-to-Premium period visibility rule:
 * - Both viewer and event owner must have active Premium.
 * - Owner can always see their own periods while Premium.
 * - Premium friends can see periods even on Free/Busy privacy; hidden only on Private.
 */
export function canViewEventPeriods({
  viewerIsPremium,
  ownerIsPremium,
  isOwner = false,
  ownerPrivacyLevel = 'freebusy'
}) {
  if (!viewerIsPremium || !ownerIsPremium) return false;
  if (isOwner) return true;
  return ownerPrivacyLevel !== 'private';
}

export function partitionFriendsByPremium(friends = [], now = new Date()) {
  const premiumFriends = [];
  const nonPremiumFriends = [];

  (friends || []).forEach((friend) => {
    if (isProfilePremium(friend, now)) {
      premiumFriends.push(friend);
    } else {
      nonPremiumFriends.push(friend);
    }
  });

  return { premiumFriends, nonPremiumFriends };
}

function parseMinutes(timeStr) {
  if (timeStr === '24:00') return 1440;
  const match = TIME_PATTERN.exec(String(timeStr || '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes(totalMinutes) {
  const clamped = Math.max(0, Math.min(1440, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function validateEventPeriods(periods = [], eventStartTime, eventEndTime) {
  const eventStartMin = parseMinutes(eventStartTime);
  const eventEndMin = parseMinutes(eventEndTime);
  const errors = [];
  const normalized = [];

  if (eventStartMin === null || eventEndMin === null || eventEndMin <= eventStartMin) {
    return { valid: false, errors: ['Parent blocked time range is invalid.'], periods: [] };
  }

  (periods || []).forEach((period, index) => {
    const title = String(period?.title || '').trim();
    const startTime = String(period?.startTime ?? period?.start_time ?? '').trim();
    const endTime = String(period?.endTime ?? period?.end_time ?? '').trim();

    if (!title) {
      errors.push(`Period #${index + 1} needs a subject or activity name.`);
      return;
    }
    if (title.length > 100) {
      errors.push(`Period "${title.slice(0, 20)}..." is longer than 100 characters.`);
      return;
    }

    const startMin = parseMinutes(startTime);
    const endMin = parseMinutes(endTime);
    if (startMin === null || endMin === null) {
      errors.push(`Period "${title}" has an invalid start or end time.`);
      return;
    }
    if (endMin <= startMin) {
      errors.push(`Period "${title}" must end after it starts.`);
      return;
    }
    if (startMin < eventStartMin || endMin > eventEndMin) {
      errors.push(`Period "${title}" (${startTime}–${endTime}) must stay inside ${eventStartTime}–${eventEndTime}.`);
      return;
    }

    normalized.push({
      title,
      startTime: formatMinutes(startMin),
      endTime: formatMinutes(endMin),
      startMin,
      endMin
    });
  });

  normalized.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  return {
    valid: errors.length === 0,
    errors,
    periods: normalized.map((p, idx) => ({
      title: p.title,
      startTime: p.startTime,
      endTime: p.endTime,
      sortOrder: idx
    }))
  };
}

function shiftTimeByDelta(timeStr, deltaMinutes) {
  const mins = parseMinutes(timeStr);
  if (mins === null) return timeStr;
  let shifted = mins + deltaMinutes;
  if (shifted < 0) shifted += 1440;
  if (shifted > 1440) shifted -= 1440;
  return formatMinutes(shifted);
}

export function convertPeriodsToDisplay(periods = [], timezone = 'BST') {
  const delta = timezone === 'GMT' ? 0 : 60;
  return (periods || [])
    .map((p, idx) => ({
      id: p.id,
      eventId: p.event_id || p.eventId,
      userId: p.user_id || p.userId,
      title: p.title,
      startTime: delta === 0 ? (p.start_time || p.startTime) : shiftTimeByDelta(p.start_time || p.startTime, delta),
      endTime: delta === 0 ? (p.end_time || p.endTime) : shiftTimeByDelta(p.end_time || p.endTime, delta),
      sortOrder: p.sort_order ?? p.sortOrder ?? idx
    }))
    .sort((a, b) => (parseMinutes(a.startTime) ?? 0) - (parseMinutes(b.startTime) ?? 0));
}

export function convertPeriodsToGmt(periods = [], timezone = 'BST') {
  const delta = timezone === 'GMT' ? 0 : -60;
  return (periods || []).map((p, idx) => ({
    title: String(p.title || '').trim(),
    start_time: delta === 0 ? (p.startTime || p.start_time) : shiftTimeByDelta(p.startTime || p.start_time, delta),
    end_time: delta === 0 ? (p.endTime || p.end_time) : shiftTimeByDelta(p.endTime || p.end_time, delta),
    sort_order: idx
  }));
}

export function findActivePeriod(displayPeriods = [], now = new Date()) {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return (displayPeriods || []).find((p) => {
    const startMin = parseMinutes(p.startTime || p.start_time);
    const endMin = parseMinutes(p.endTime || p.end_time);
    if (startMin === null || endMin === null) return false;
    return nowMinutes >= startMin && nowMinutes < endMin;
  }) || null;
}
