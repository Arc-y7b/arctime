import { ViewportBoundary, MobileCalendarState, SwipeGestureDetector, isPastDay, MobilePresenter } from './mobile.js?v=3.3';
import { readCalendarState, createCalendarUrl } from './calendar-url.js';
import { appendChatMessageContent } from './chat-links.js';
import {
  formatDateKey,
  parseDateKey,
  getWeekdayIndexFromDateKey,
  getDateKeyForWeekDay,
  resolveEventDateKey,
  gmtEventToDisplay,
  displayDateTimeToGmt,
  isDateTimeInPast,
  getNowInTimezone,
  computeQuickBusyWindow,
  isQuickBusyEventActiveNow
} from './event-dates.js?v=1.2';
import {
  validateSignupEmailFormat,
  isEmailNotConfirmedError
} from './email-validation.js?v=1.0';
import {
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
} from './premium.js?v=1.1';

/**
 * ARCTIME CLIENT ENGINE
 * Handles mock database, calendar collision solver, interval-arithmetic scheduler,
 * and high-fidelity UI transitions.
 */

// -------------------------------------------------------------
// 1. DATA MODELS & INITIAL STATE
// -------------------------------------------------------------

const initialCalendarState = readCalendarState(window.location.search);
let mobilePresenter = null;

// Active state of the application
const state = {
  currentWeekStart: initialCalendarState.currentWeekStart,
  activeView: initialCalendarState.activeView,
  userAvailability: 'free', // 'free' or 'busy'
  highlightCommonFree: true,
  selectedFriends: [], // No friends selected by default
  durationMinutes: 60,
  timezone: 'GMT', // Default active timezone (UTC+0)
  copiedEvent: JSON.parse(localStorage.getItem('arctime_copied_event')) || null,
  editingEventId: null,
  
  // Auth
  user: null,
  session: null,
  
  // User profile & privacy settings
  username: '',
  usernameHandle: '',
  userId: null,
  avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAH0AAACACAMAAAARUpbQAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAABXUExURSQmJywuMDY4OS4wMj9BQkZISV1fYV5hYmttbm9xc21vcXBydGdpak5QUh8hImVnamhqbGxub2xucGlrbFZYWXByc01PUT0/QXFzdHBvcmpsbW1wb////8q1kaEAAAABYktHRBycBEEHAAAAB3RJTUUH6gYLEzQPFr8TqgAAACp0RVh0Q3JlYXRpb24gVGltZQBUaHUgMTEgSnVuIDIwMjYgMjA6NTA6NTkgQlNUdvb+bgAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0wNi0xMVQxOTo1MDo1OSswMDowMHzKYdgAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMDYtMTFUMTk6NTA6NTkrMDA6MDANl9lkAAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTA2LTExVDE5OjUyOjE1KzAwOjAwHZ1MCAAAABl0RVh0U29mdHdhcmUAZ25vbWUtc2NyZWVuc2hvdO8Dvz4AAAUESURBVGje7ZvdcqM6DIADiUESJkZrQ9Ke93/PM0CSZlNbtoPTzuxEF+0V+awfy0Iyu91b3vKWt7zlLW95y1t2VX0v+58D7w+qaVtAJFiEsNNN26u6ei33uKvq3gyEhEjEf+gqTMSI1qn6dfBKuYGREIC+yWwDGpHN9JoF1L1GXCwNAOzlz6tCalRxF9QOEYE81G+rQDRTUX7dEDIkoFfBzvbFtkHtsEsFX6XTZexfTYDAq96YswBz2g4/6e4ST5l0QOo3ql/1iMQ3h2fpjjCawyaPNx1BDvEeviSlfgOcs5T1Rp971vrKbmUTWTTPJT933qz57AC0z+DdmZeHN/M7nY93Z4YydBqztXfnkQrBiTBTe3fGMuALHnLwCmOp5ePj4/r/I0n79FPntD6RQP9IpBO6VPh+Pcdly2epnoGvGoSo7jM40/cqiT7hWkfEoi4Tj5Di+jr+QzwfuczMn/Mf+5lW9HQptm8xhh601uZB9DBYuexjGuO2VzIcwH4jfy0BpOMYEKpjJN61QGfiMPrCD8MJuthp3yMI4WZNTLSgO0Mk5dUgGf4zChe1JxrlwOs74sAjzEMC3BhtpdiTlK9x3k0BeNzsFxG0FzNe34WezIAb/SeMFzxfaQ6uO9HouvJMQpGrRmHDpMPNIJheB2vcJhzwsY2e7vnQC0YtZMoc1Y2xYTWCcaeE95b0mDNyzqHQUSedLxkxJ5seAuf8XjqjstxuTPgtCMgf9QqFYMmkC1HPJpRlf4Luz7bVgOXoUq73Or4S31hzdZfovj13QBBKk2K6A2DroZ+QIdwUKxfzQMaTbHskoSOXBzc2fFyBN+xakmrCTDqwVOJ46K4k3YqdTU/QO5TK8Wy6FPS9l04F6cJv+WrLsnTpt/J1L7bjfoIOv0sXX2un36R7dacfo7tcel5dJ/u9+6fpOjvmW5EOWY6PtNY9p0wjt0yylIdseqxhU8zwfnpk5pZuei1tNyBvZVVHZo3pyoNsxdFHrzTJkhp4OtLmRE+ijQX93CYs4nQ6e1/kJpSfgyTlo/DAS2yNsSmz1Ke8yACxH0H/e1yl47MQkN+ktQWI6M5joHPjEiYxc4s4yB7izxNhoGulUmau80Dazl3qRxksACf0yk2gbVTZhId5ueXCD3JbWOxppmDLrE8Zgt1D/1vlpnJk9QzEGGwXpowl/tJ44V9VZ45anona8EzaRJVf3K6/HEADw9bq0FGzc9SLMhFezTztAZEZsOLHsOAgM1IDLCaKgy/nwHoPPKysCMBOSxmBrvlszMi0njGS6Yeh7xVpyKVWa8NxQMw3PkrwX8FXLjtBPlvsYAyOxQel1wTzexSxgt3nbNdvai/g0OXXQgV9+CNbOED8qaQZlB2uuPCS+vJy7J2ryD2Dzsuusou4CPWH9NAFMcfpn9trPcrDVHqKr4JnOJVcrpV+UhstXvxGFZ+GL7tOH/4vrScJMO3+3q0nhKvvQxy6EsHDJvmh0yDzXZ8NmXDFU5vH7iil8x/PDU/cJTGcWHrID7kr3brr02SfnVJ5XbfMjqLbdKldmU9bSrjxvou7rZgp9iF2yi1lfmSe9rV+Iq/bPBV+Ya+3FXZ/N1wSv0x93B5dGLGP1OTi419+n2FR9v1FPcAFobV/6ziVWqenJa6JwY49RrP9ypVd8Ys7zaaXNbibbGuP5HvhmqqoNSfdO6VZrWTUrtX/ylkCTHjTntN+R/0O+9pKgd92gAAAAASUVORK5CYII=',
  privacyLevel: 'freebusy',
  
  // Pending friend requests
  sentRequests: [],
  incomingRequests: [],
  
  // Notifications Center Log
  notifications: JSON.parse(localStorage.getItem('arctime_notifications')) || [],
  unreadCount: parseInt(localStorage.getItem('arctime_unread_count') || '0', 10),
  
  // App database
  friends: {},
  friendsData: [], // Raw friend profile objects from Supabase

  // Base calendar events
  events: [],

  // Realtime subscriptions
  _eventsChannel: null,
  _requestsChannel: null,
  _messagesChannel: null,
  _groupMessagesChannel: null,
  _subscriptionChannel: null,
  chatPreviews: {},
  groupChatPreviews: {},
  activeChatType: null, // 'dm' | 'group' | null
  activeChatFriendId: null,
  activeChatGroupId: null,
  groupChats: [],
  chatMessages: [],
  chatMessagesOffset: 0,
  chatHasMoreMessages: false,

  // ArcTime Premium (£5/month) & Admin
  subscription: null,
  isPremium: false,
  isAdmin: false,
  premiumSchemaMissing: false
};

function isCurrentUserPremium() {
  return Boolean(state.isAdmin || state.isPremium || isSubscriptionActive(state.subscription));
}

function getEventOwnerMeta(event) {
  if (!event) return { isOwner: false, ownerIsPremium: false, ownerPrivacyLevel: 'freebusy' };
  const isOwner = event.owner === 'user' || (event.userId && event.userId === state.userId);
  if (isOwner) {
    return {
      isOwner: true,
      ownerIsPremium: isCurrentUserPremium(),
      ownerPrivacyLevel: state.privacyLevel || 'freebusy'
    };
  }
  const friend = state.friends[event.userId || event.owner];
  return {
    isOwner: false,
    ownerIsPremium: Boolean(friend?.isPremium),
    ownerPrivacyLevel: friend?.privacyLevel || 'freebusy'
  };
}

function getVisibleDisplayPeriodsForEvent(event) {
  if (!event || !Array.isArray(event.periods) || event.periods.length === 0) return [];
  const { isOwner, ownerIsPremium, ownerPrivacyLevel } = getEventOwnerMeta(event);
  if (!canViewEventPeriods({
    viewerIsPremium: isCurrentUserPremium(),
    ownerIsPremium,
    isOwner,
    ownerPrivacyLevel
  })) {
    return [];
  }
  return convertPeriodsToDisplay(event.periods, state.timezone);
}

async function attachPeriodsToEvents(appEvents) {
  if (!Array.isArray(appEvents) || appEvents.length === 0) return appEvents || [];
  if (!isCurrentUserPremium()) {
    return appEvents.map(ev => ({ ...ev, periods: [] }));
  }

  const eventIds = appEvents.filter(ev => ev && ev.id && !String(ev.id).endsWith('-sim-busy')).map(ev => ev.id);
  const { data: periods, error } = await arctimeGetEventPeriods(eventIds);
  if (error || !periods) {
    return appEvents.map(ev => ({ ...ev, periods: ev.periods || [] }));
  }

  const byEvent = {};
  periods.forEach(p => {
    if (!byEvent[p.event_id]) byEvent[p.event_id] = [];
    byEvent[p.event_id].push(p);
  });

  return appEvents.map(ev => ({
    ...ev,
    periods: byEvent[ev.id] || []
  }));
}

// -------------------------------------------------------------
// 2. HELPER UTILITIES
// -------------------------------------------------------------

// Updates display state of floating clipboard banner
function updateClipboardBanner() {
  const banner = document.getElementById('clipboardBanner');
  const titleEl = document.getElementById('clipboardEventTitle');
  if (state.copiedEvent) {
    if (titleEl) titleEl.textContent = state.copiedEvent.title;
    if (banner) banner.classList.add('show');
  } else {
    if (banner) banner.classList.remove('show');
  }
}

function mapDbEventToAppEvent(dbEvent) {
  if (!dbEvent) return null;
  
  let owner = 'user';
  if (dbEvent.event_type === 'group') {
    owner = 'shared';
  } else if (dbEvent.user_id && dbEvent.user_id !== state.userId) {
    owner = dbEvent.user_id;
  }
  
  return {
    id: dbEvent.id,
    owner: owner,
    title: dbEvent.title,
    eventDate: resolveEventDateKey(dbEvent),
    dayIndex: dbEvent.day_index,
    startTime: dbEvent.start_time,
    endTime: dbEvent.end_time,
    category: dbEvent.category,
    notes: dbEvent.notes,
    eventType: dbEvent.event_type,
    userId: dbEvent.user_id,
    attendees: Array.isArray(dbEvent.event_attendees)
      ? dbEvent.event_attendees.map(a => a.user_id)
      : [],
    periods: Array.isArray(dbEvent.event_periods) ? dbEvent.event_periods : [],
    createdAt: dbEvent.created_at
  };
}

// Time conversion: "HH:MM" -> minutes from midnight
function timeToMinutes(timeStr) {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

// Time conversion: minutes from midnight -> "HH:MM" (24h)
function minutesToTimeStr(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

// Time conversion: minutes from midnight -> "H:MM AM/PM" (12h)
function minutesToTwelveHourStr(totalMinutes) {
  let hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12; // 0 should be 12
  const minStr = minutes.toString().padStart(2, '0');
  return `${hours}:${minStr} ${ampm}`;
}

// Retrieve formatted full date string for a given dayIndex
function getDateOfIndex(dayIndex) {
  const d = new Date(state.currentWeekStart);
  d.setDate(d.getDate() + dayIndex);
  return d;
}

/**
 * Shifts a time (represented as dayIndex and timeStr in GMT) to the active timezone (GMT or BST).
 * BST is GMT + 1 hour (+60 minutes).
 */
function gmtToDisplay(dayIndex, timeStr) {
  if (state.timezone === 'GMT') {
    return { dayIndex, timeStr };
  }
  const totalMin = timeToMinutes(timeStr) + 60;
  let newDayIndex = dayIndex;
  let adjustedMin = totalMin;
  
  if (totalMin >= 1440) {
    adjustedMin = totalMin - 1440;
    newDayIndex = (dayIndex + 1) % 7;
  }
  
  return {
    dayIndex: newDayIndex,
    timeStr: minutesToTimeStr(adjustedMin)
  };
}

/**
 * Shifts a time (represented as dayIndex and timeStr in Display time) to GMT.
 * BST to GMT is -1 hour (-60 minutes).
 */
function displayToGmt(dayIndex, timeStr) {
  if (state.timezone === 'GMT') {
    return { dayIndex, timeStr };
  }
  const totalMin = timeToMinutes(timeStr) - 60;
  let newDayIndex = dayIndex;
  let adjustedMin = totalMin;
  
  if (totalMin < 0) {
    adjustedMin = totalMin + 1440;
    newDayIndex = (dayIndex - 1 + 7) % 7;
  }
  
  return {
    dayIndex: newDayIndex,
    timeStr: minutesToTimeStr(adjustedMin)
  };
}

/**
 * Convert a GMT slot interval object to display timezone.
 */
function slotToDisplay(slot) {
  if (state.timezone === 'GMT') {
    return slot;
  }
  let newDay = slot.dayIndex;
  let newStart = slot.start + 60;
  let newEnd = slot.end + 60;
  
  if (newStart >= 1440) {
    newStart -= 1440;
    newEnd -= 1440;
    newDay = (newDay + 1) % 7;
  }
  
  return {
    dayIndex: newDay,
    start: newStart,
    end: newEnd,
    length: slot.length
  };
}

// Get day name
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// -------------------------------------------------------------
// 3. INTERVAL ARITHMETIC SCHEDULER
// -------------------------------------------------------------

/**
 * Subtracts a busy interval [busyStart, busyEnd] from a list of free intervals.
 * @param {Array<{start: number, end: number}>} freeList 
 * @param {number} busyStart 
 * @param {number} busyEnd 
 * @returns {Array<{start: number, end: number}>}
 */
function subtractInterval(freeList, busyStart, busyEnd) {
  const result = [];
  for (const interval of freeList) {
    // Case 1: No overlap
    if (busyEnd <= interval.start || busyStart >= interval.end) {
      result.push(interval);
    }
    // Case 2: Busy interval entirely covers free interval
    else if (busyStart <= interval.start && busyEnd >= interval.end) {
      // Free interval completely eaten up
      continue;
    }
    // Case 3: Busy interval splits the free interval in two
    else if (busyStart > interval.start && busyEnd < interval.end) {
      result.push({ start: interval.start, end: busyStart });
      result.push({ start: busyEnd, end: interval.end });
    }
    // Case 4: Busy overlaps left side
    else if (busyStart <= interval.start && busyEnd < interval.end) {
      result.push({ start: busyEnd, end: interval.end });
    }
    // Case 5: Busy overlaps right side
    else if (busyStart > interval.start && busyEnd >= interval.end) {
      result.push({ start: interval.start, end: busyStart });
    }
  }
  return result;
}

/**
 * Intersects two lists of intervals.
 * @param {Array<{start: number, end: number}>} listA 
 * @param {Array<{start: number, end: number}>} listB 
 * @returns {Array<{start: number, end: number}>}
 */
function intersectIntervalLists(listA, listB) {
  const result = [];
  for (const a of listA) {
    for (const b of listB) {
      const start = Math.max(a.start, b.start);
      const end = Math.min(a.end, b.end);
      if (start < end) {
        result.push({ start, end });
      }
    }
  }
  return result;
}

/**
 * Calculates all free time blocks in the week where the User AND all checked friends are free.
 * Day window: 12:00 AM (0 mins) to 12:00 AM next day (1440 mins) — 24/7 Schedule.
 */
function calculateCommonFreeSlots(durationMins) {
  const commonSlots = [];
  
  // Loop through days: Mon to Sun of the active week
  for (let d = 0; d < 7; d++) {
    const dayDateKey = getDateKeyForWeekDay(state.currentWeekStart, d);
    // Initial free range: 24 Hour Day (0 to 1440 minutes)
    let dayFreeIntervals = [{ start: 0, end: 1440 }];
    
    // Gather all relevant events causing "busy" states on this exact date
    const busyEvents = [];
    
    // 1. User events (if user set their status to busy, we count their calendar. 
    // Usually coordination apps require user calendar. Let's make Aarav always synced)
    state.events.forEach(event => {
      if (event.eventDate === dayDateKey) {
        const start = timeToMinutes(event.startTime);
        const end = timeToMinutes(event.endTime);
        
        if (event.owner === 'user') {
          // If user set their schedule sharing to completely private, exclude their busy events
          if (state.privacyLevel !== 'private') {
            busyEvents.push({ start, end, label: 'You' });
          }
        } else if (event.owner === 'shared') {
          // Shared event affects everyone attending
          busyEvents.push({ start, end, label: 'Group Plan' });
        } else if (state.selectedFriends.includes(event.owner)) {
          // Checked friend
          busyEvents.push({ start, end, label: state.friends[event.owner].name });
        }
      }
    });

    // Subtract all busy times from the day's availability
    busyEvents.forEach(busy => {
      dayFreeIntervals = subtractInterval(dayFreeIntervals, busy.start, busy.end);
    });

    // Filter free blocks that are long enough for the requested duration
    dayFreeIntervals.forEach(interval => {
      const length = interval.end - interval.start;
      if (length >= durationMins) {
        commonSlots.push({
          dayIndex: d,
          start: interval.start,
          end: interval.end,
          length: length
        });
      }
    });
  }
  
  return commonSlots;
}

// -------------------------------------------------------------
// 4. CALENDAR COLLISION / OVERLAP SOLVER
// -------------------------------------------------------------

/**
 * Assigns left layout coordinates and widths to calendar events so that overlapping cards
 * display beautifully in parallel columns, exactly like Google Calendar.
 */
function layoutDayEvents(visibleEvents) {
  // Sort events by starting time
  const sorted = [...visibleEvents].sort((a, b) => {
    return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
  });

  const columns = []; // Array of columns, where each column is an array of events
  
  sorted.forEach(event => {
    const eventStart = timeToMinutes(event.startTime);
    let placed = false;
    
    // Try to place in an existing column
    for (let c = 0; c < columns.length; c++) {
      const lastEventInCol = columns[c][columns[c].length - 1];
      const colEnd = timeToMinutes(lastEventInCol.endTime);
      
      if (eventStart >= colEnd) {
        columns[c].push(event);
        event.colIndex = c;
        placed = true;
        break;
      }
    }
    
    // Create new column if it couldn't fit
    if (!placed) {
      columns.push([event]);
      event.colIndex = columns.length - 1;
    }
  });

  // Calculate width and position offsets based on total column count
  const totalCols = columns.length;
  sorted.forEach(event => {
    event.colCount = totalCols;
    // Calculate span: how many columns can this event stretch into?
    let maxColSpan = 1;
    for (let c = event.colIndex + 1; c < totalCols; c++) {
      // Check if any event in column c overlaps with this event
      const eventStart = timeToMinutes(event.startTime);
      const eventEnd = timeToMinutes(event.endTime);
      const colOverlap = columns[c].some(other => {
        const otherStart = timeToMinutes(other.startTime);
        const otherEnd = timeToMinutes(other.endTime);
        return (eventStart < otherEnd && eventEnd > otherStart);
      });
      
      if (!colOverlap) {
        maxColSpan++;
      } else {
        break; // Stumbles on an obstacle, stop extending
      }
    }
    event.colSpan = maxColSpan;
  });

  return sorted;
}

// -------------------------------------------------------------
// 5. RENDERING ENGINE
// -------------------------------------------------------------

// DOM Cache
const friendsListContainer = document.getElementById('friendsListContainer');
const currentDateDisplay = document.getElementById('currentDateDisplay');
const calendarGridHeader = document.getElementById('calendarGridHeader');
const timeLabelsColumn = document.getElementById('timeLabelsColumn');
const daysColumnsWrapper = document.getElementById('daysColumnsWrapper');
const activeAttendeesList = document.getElementById('activeAttendeesList');
const suggestionsList = document.getElementById('suggestionsList');
const sharedEventsList = document.getElementById('sharedEventsList');

// Modals
const bookingModal = document.getElementById('bookingModal');
const addFriendModal = document.getElementById('addFriendModal');
const modalFriendsCheckboxContainer = document.getElementById('modalFriendsCheckboxContainer');
const eventActionModal = document.getElementById('eventActionModal');
const pasteActionModal = document.getElementById('pasteActionModal');

// Forms & Controls
const bookingForm = document.getElementById('bookingForm');
const addFriendForm = document.getElementById('addFriendForm');
const durationSelect = document.getElementById('durationSelect');
const toggleCommonFreeHighlight = document.getElementById('toggleCommonFreeHighlight');
const findTimesBtn = document.getElementById('findTimesBtn');
const timezoneSelect = document.getElementById('timezoneSelect');

// Wallpaper Cache Elements
const uploadWallpaperBtn = document.getElementById('uploadWallpaperBtn');
const wallpaperInput = document.getElementById('wallpaperInput');
const resetWallpaperBtn = document.getElementById('resetWallpaperBtn');
const wallpaperBgLayer = document.getElementById('wallpaperBgLayer');
const wallpaperAdjusters = document.getElementById('wallpaperAdjusters');
const wallpaperOpacityInput = document.getElementById('wallpaperOpacity');
const wallpaperBlurInput = document.getElementById('wallpaperBlur');

// Settings Elements
const openSettingsBtn = document.getElementById('openSettingsBtn');
const userProfileCard = document.getElementById('userProfileCard');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const cancelSettingsBtn = document.getElementById('cancelSettingsBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const settingsDrawer = document.getElementById('settingsDrawer');
const settingsDrawerBackdrop = document.getElementById('settingsDrawerBackdrop');
const settingsUsername = document.getElementById('settingsUsername');
const settingsUserUsername = document.getElementById('settingsUserUsername');
const settingsUsernameWarning = document.getElementById('settingsUsernameWarning');
const settingsPrivacy = document.getElementById('settingsPrivacy');
const settingsAvatarPreview = document.getElementById('settingsAvatarPreview');
const triggerAvatarUploadBtn = document.getElementById('triggerAvatarUploadBtn');
const avatarInput = document.getElementById('avatarInput');
const userProfileName = document.getElementById('userProfileName');
const userProfileAvatar = document.getElementById('userProfileAvatar');

// Friends Hub View Elements
const showCalendarBtn = document.getElementById('showCalendarBtn');
const showFriendsHubBtn = document.getElementById('showFriendsHubBtn');
const showChatsBtn = document.getElementById('showChatsBtn');
const showPremiumBtn = document.getElementById('showPremiumBtn');
const calendarWrapper = document.getElementById('calendarWrapper');
const friendsHubWrapper = document.getElementById('friendsWrapper');
const chatsWrapper = document.getElementById('chatsWrapper');
const premiumWrapper = document.getElementById('premiumWrapper');
const chatFriendsList = document.getElementById('chatFriendsList');
const chatGroupsList = document.getElementById('chatGroupsList');
const chatThreadEmpty = document.getElementById('chatThreadEmpty');
const chatThread = document.getElementById('chatThread');
const chatMessagesList = document.getElementById('chatMessagesList');
const chatThreadAvatar = document.getElementById('chatThreadAvatar');
const chatThreadGroupIcon = document.getElementById('chatThreadGroupIcon');
const chatThreadSubtitle = document.getElementById('chatThreadSubtitle');
const chatGroupActions = document.getElementById('chatGroupActions');
const chatPremiumLockBanner = document.getElementById('chatPremiumLockBanner');
const chatThreadName = document.getElementById('chatThreadName');
const chatBackBtn = document.getElementById('chatBackBtn');
const chatMessageForm = document.getElementById('chatMessageForm');
const chatMessageInput = document.getElementById('chatMessageInput');
const sendChatMessageBtn = document.getElementById('sendChatMessageBtn');
const loadOlderMessagesBtn = document.getElementById('loadOlderMessagesBtn');
const pendingRequestsBadge = document.getElementById('pendingRequestsBadge');
const schedulerPanel = document.querySelector('.scheduler-panel');

// Request Form elements
const sendRequestForm = document.getElementById('sendRequestForm');
const requestFriendName = document.getElementById('requestFriendName');
const requestFriendUsername = document.getElementById('requestFriendUsername');
const requestFriendColor = document.getElementById('requestFriendColor');
const requestFriendPreset = document.getElementById('requestFriendPreset');
const usernameWarning = document.getElementById('usernameWarning');
const usernameWarningText = document.getElementById('usernameWarningText');

// List Containers
const incomingRequestsContainer = document.getElementById('incomingRequestsContainer');
const sentRequestsContainer = document.getElementById('sentRequestsContainer');
const directoryContainer = document.getElementById('directoryContainer');

// Navigation buttons
const prevWeekBtn = document.getElementById('prevWeekBtn');
const nextWeekBtn = document.getElementById('nextWeekBtn');
const todayBtn = document.getElementById('todayBtn');
const viewWeekBtn = document.getElementById('viewWeekBtn');
const viewMonthBtn = document.getElementById('viewMonthBtn');

// Initialize Lucide Icons
function reloadIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// Print customized toasts
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  const iconName = type === 'success' ? 'check-circle' : 'info';
  toast.innerHTML = `
    <i data-lucide="${iconName}"></i>
    <span>${message}</span>
  `;
  
  container.appendChild(toast);
  reloadIcons();
  
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 4000);
}

const DEFAULT_AVATAR_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#3b82f6"/><stop offset="100%" stop-color="#8b5cf6"/>' +
    '</linearGradient></defs>' +
    '<rect width="80" height="80" rx="40" fill="url(#g)"/>' +
    '<circle cx="40" cy="31" r="14" fill="rgba(255,255,255,0.92)"/>' +
    '<path d="M16 70c4-14 14-21 24-21s20 7 24 21" fill="rgba(255,255,255,0.92)"/>' +
    '</svg>'
  );

// Render the left sidebar friend list checkboxes
function renderFriendsSidebar() {
  friendsListContainer.replaceChildren();
  
  Object.values(state.friends).forEach(friend => {
    const isChecked = state.selectedFriends.includes(friend.id);
    const item = document.createElement('div');
    item.className = `friend-item ${isChecked ? 'active' : ''}`;
    item.dataset.id = friend.id;
    item.title = friend.name;

    const left = document.createElement('div');
    left.className = 'friend-left';

    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'friend-avatar-wrapper';
    const img = document.createElement('img');
    img.src = normalizeAvatarUrl(friend.avatar);
    img.alt = '';
    img.className = 'friend-avatar';
    img.addEventListener('error', () => {
      if (img.src !== DEFAULT_AVATAR_URL) img.src = DEFAULT_AVATAR_URL;
    });
    const dot = document.createElement('span');
    dot.className = 'friend-color-indicator';
    dot.style.backgroundColor = friend.color;
    avatarWrap.append(img, dot);

    const info = document.createElement('div');
    info.className = 'friend-info';

    const nameRow = document.createElement('span');
    nameRow.className = 'friend-name';
    const nameText = document.createElement('span');
    nameText.className = 'friend-name-text';
    nameText.textContent = friend.name;
    nameRow.appendChild(nameText);

    if (friend.isPremium) {
      const crown = document.createElement('span');
      crown.className = 'premium-crown-badge';
      crown.title = 'ArcTime Premium';
      crown.innerHTML = '<i data-lucide="crown" style="width: 12px; height: 12px;"></i>';
      nameRow.appendChild(crown);
    }

    const statusEl = document.createElement('span');
    statusEl.className = 'friend-status';
    statusEl.textContent = friend.status;

    info.append(nameRow, statusEl);
    left.append(avatarWrap, info);

    const checkbox = document.createElement('div');
    checkbox.className = 'friend-checkbox-custom';
    checkbox.innerHTML = '<i data-lucide="check"></i>';

    item.append(left, checkbox);
    
    // Toggle active selection on click
    item.addEventListener('click', () => {
      const index = state.selectedFriends.indexOf(friend.id);
      if (index > -1) {
        state.selectedFriends.splice(index, 1);
        showToast(`Hid ${friend.name}'s calendar`);
      } else {
        state.selectedFriends.push(friend.id);
        showToast(`Showing ${friend.name}'s calendar overlays`);
      }
      
      renderFriendsSidebar();
      renderActiveAttendeeChips();
      renderCalendar();
      updateSmartSuggestions();
    });
    
    friendsListContainer.appendChild(item);
  });
  
  reloadIcons();
}

// Render chips under the smart slot finder
function renderActiveAttendeeChips() {
  activeAttendeesList.innerHTML = '';
  
  // User is always included
  const userChip = document.createElement('div');
  userChip.className = 'attendee-chip';
  userChip.innerHTML = `<span class="attendee-chip-dot" style="background-color: #3b82f6"></span> You`;
  activeAttendeesList.appendChild(userChip);
  
  state.selectedFriends.forEach(fid => {
    const friend = state.friends[fid];
    if (friend) {
      const chip = document.createElement('div');
      chip.className = 'attendee-chip';
      chip.innerHTML = `
        <span class="attendee-chip-dot" style="background-color: ${friend.color}"></span>
        ${friend.name.split(' ')[0]}
      `;
      activeAttendeesList.appendChild(chip);
    }
  });
}

function getVisibleEventsForDateKey(dateKey) {
  return state.events.map(event => {
    const display = gmtEventToDisplay(event.eventDate, event.dayIndex, event.startTime, event.endTime, state.timezone);
    return {
      ...event,
      displayDate: display.eventDate,
      displayDayIndex: display.dayIndex,
      displayStartTime: display.startTime,
      displayEndTime: display.endTime
    };
  }).filter(event => {
    if (event.displayDate !== dateKey) return false;
    if (event.owner === 'user') return true;
    if (event.owner === 'shared') return true;
    if (state.selectedFriends.includes(event.owner)) return true;
    return false;
  }).sort((a, b) => timeToMinutes(a.displayStartTime) - timeToMinutes(b.displayStartTime));
}

function updateDayHeaderEventIndicators() {
  const headers = document.querySelectorAll('#calendarGridHeader .day-header');
  headers.forEach((hdr, idx) => {
    const dateKey = getDateKeyForWeekDay(state.currentWeekStart, idx);
    const hasEvents = getVisibleEventsForDateKey(dateKey).length > 0;
    hdr.classList.toggle('has-events', hasEvents);
  });
}

// Generate the top day headers (Mon - Sun) with actual calendar dates
function renderCalendarHeader() {
  // Clear headers except first space
  calendarGridHeader.innerHTML = '<div class="time-col-header"></div>';
  
  const nowDisplay = getNowInTimezone(state.timezone);
  
  for (let i = 0; i < 7; i++) {
    const date = getDateOfIndex(i);
    const isSameDay = getDateKeyForWeekDay(state.currentWeekStart, i) === nowDisplay.dateKey;
                      
    const dayHeader = document.createElement('div');
    dayHeader.className = `day-header ${isSameDay ? 'is-today' : ''}`;
    dayHeader.setAttribute('role', 'button');
    dayHeader.setAttribute('tabindex', '0');
    
    const dayLabel = DAY_NAMES[i].substring(0, 3);
    const dateNum = date.getDate();
    
    dayHeader.innerHTML = `
      <span class="day-header-name">${dayLabel}</span>
      <span class="day-header-number">${dateNum}</span>
      <span class="day-header-dot" aria-hidden="true"></span>
    `;
    
    // Mobile active day click listener: switch to tapped day & jump straight to its plan
    dayHeader.addEventListener('click', () => {
      if (document.body.classList.contains('is-mobile') && mobilePresenter) {
        mobilePresenter.state.activeDayIndex = i;
        updateMobileActiveDay({ scrollToEvents: true });
      }
    });
    
    calendarGridHeader.appendChild(dayHeader);
  }
  
  // Update Navbar Title
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const startMonth = months[state.currentWeekStart.getMonth()];
  const startYear = state.currentWeekStart.getFullYear();
  currentDateDisplay.textContent = `${startMonth} ${startYear}`;
  
  updateDayHeaderEventIndicators();
  if (typeof updateMobileActiveDay === 'function') {
    updateMobileActiveDay();
  }
}

// Generate hour labels on the side
function renderTimeLabels() {
  timeLabelsColumn.innerHTML = '';
  // 12:00 AM to 11:00 PM (24 hours)
  for (let hour = 0; hour < 24; hour++) {
    const label = document.createElement('div');
    label.className = 'time-label';
    const ampm = hour >= 12 ? 'PM' : 'AM';
    let displayHour = hour % 12;
    if (displayHour === 0) displayHour = 12;
    label.textContent = `${displayHour}:00 ${ampm}`;
    timeLabelsColumn.appendChild(label);
  }
}

// Main rendering of the calendar columns, overlays, and events
function renderWeekView() {
  daysColumnsWrapper.innerHTML = '';
  
  // Add 7 day columns
  for (let d = 0; d < 7; d++) {
    const dayColumn = document.createElement('div');
    dayColumn.className = 'day-column';
    dayColumn.dataset.day = d;
    
    // Add click trigger to make manual slot booking or paste a copied slot
    dayColumn.addEventListener('click', (e) => {
      if (e.target === dayColumn) {
        const rect = dayColumn.getBoundingClientRect();
        const clickY = e.clientY - rect.top;
        const clickedMinTotal = clickY; // Height is 1440px for 24h, 1px = 1min
        // Round to nearest 30 mins
        const roundedMin = Math.round(clickedMinTotal / 30) * 30;
        
        const columnDateKey = getDateKeyForWeekDay(state.currentWeekStart, d);
        const startTimeStr = minutesToTimeStr(roundedMin);
        
        if (isDateTimeInPast(columnDateKey, startTimeStr, new Date(), state.timezone)) {
          showToast('Cannot book slots in the past!', 'info');
          return;
        }
        
        const endTimeStr = minutesToTimeStr(roundedMin + 60); // 1h duration default
        
        if (state.copiedEvent) {
          const clickedTime12 = minutesToTwelveHourStr(roundedMin);
          
          const onConfirm = async () => {
            // Calculate duration of copied event
            const copiedStartMin = timeToMinutes(state.copiedEvent.startTime);
            let copiedEndMin = timeToMinutes(state.copiedEvent.endTime);
            if (copiedEndMin < copiedStartMin) {
              copiedEndMin += 1440;
            }
            const duration = copiedEndMin - copiedStartMin;
            
            // Convert clicked start time on this exact display date to GMT
            const gmtDateTime = displayDateTimeToGmt(columnDateKey, startTimeStr, state.timezone);
            const gmtEventDate = gmtDateTime.eventDate;
            const gmtDayIndex = gmtDateTime.dayIndex;
            const gmtStartTime = gmtDateTime.timeStr;
            
            // Calculate End Time in GMT
            const startMinGmt = timeToMinutes(gmtStartTime);
            const endMinGmt = startMinGmt + duration;
            
            if (endMinGmt > 1440) {
              showToast('Pasted slot would exceed midnight in GMT! Opening booking modal instead.', 'info');
              openBookingModal(d, startTimeStr, endTimeStr, null, columnDateKey);
              return;
            }
            
            const gmtEndTime = minutesToTimeStr(endMinGmt);
            
            // Create pasted event via Supabase
            const { data: newEvent, error: pasteError } = await arctimeCreateEvent({
              user_id: state.userId,
              title: state.copiedEvent.title,
              event_date: gmtEventDate,
              day_index: gmtDayIndex,
              start_time: gmtStartTime,
              end_time: gmtEndTime,
              event_type: 'personal',
              category: state.copiedEvent.category || 'Busy',
              notes: state.copiedEvent.notes || ''
            });
            if (pasteError) {
              showToast('Failed to paste slot: ' + pasteError.message, 'info');
              return;
            }
            if (newEvent) state.events.push(mapDbEventToAppEvent(newEvent));
            
            addNotification('Slot Pasted', `Pasted personal slot: "${state.copiedEvent.title}"`, 'success');
            
            renderCalendar();
            renderSharedEventsWidget();
            updateSmartSuggestions();
          };
          
          const onNew = () => {
            openBookingModal(d, startTimeStr, endTimeStr);
          };
          
          openPasteActionModal(state.copiedEvent.title, clickedTime12, DAY_NAMES[d], onConfirm, onNew);
          return;
        }
        
        openBookingModal(d, startTimeStr, endTimeStr);
      }
    });

    // 1. Gather all events visible for this exact date (mapped from GMT to Display timezone)
    const columnDateKey = getDateKeyForWeekDay(state.currentWeekStart, d);
    const dayEvents = state.events.map(event => {
      const display = gmtEventToDisplay(event.eventDate, event.dayIndex, event.startTime, event.endTime, state.timezone);
      return {
        ...event,
        displayDate: display.eventDate,
        displayDayIndex: display.dayIndex,
        displayStartTime: display.startTime,
        displayEndTime: display.endTime
      };
    }).filter(event => {
      if (event.displayDate !== columnDateKey) return false;
      
      // User is always visible
      if (event.owner === 'user') return true;
      // Shared is always visible
      if (event.owner === 'shared') return true;
      // Friends if their calendar checkbox is active
      if (state.selectedFriends.includes(event.owner)) return true;
      
      return false;
    });

    // Run overlap layout solver
    const structuredEvents = layoutDayEvents(dayEvents);

    // Render Event Cards
    structuredEvents.forEach(event => {
      const eventCard = document.createElement('div');
      eventCard.className = `event-card ${event.category || 'hangout'}`;
      
      // Compute Y bounds
      const startMin = timeToMinutes(event.displayStartTime);
      const endMin = timeToMinutes(event.displayEndTime);
      
      const topOffset = startMin; // Midnight (0 mins) is top offset 0px
      const height = (endMin - startMin);
      
      eventCard.style.top = `${topOffset}px`;
      eventCard.style.height = `${height}px`;
      
      // Calculate dynamic side-by-side positioning coordinates
      const widthPct = event.colSpan * (100 / event.colCount) - 4; // margin space
      const leftPct = event.colIndex * (100 / event.colCount) + 2;
      
      eventCard.style.width = `${widthPct}%`;
      eventCard.style.left = `${leftPct}%`;
      
      // Set coloring details
      let primaryColor = '#3b82f6'; // User
      let ownerName = state.username.split(' ')[0];
      let displayTitle = event.title;
      let hoverTitle = `${event.title}\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\nOwner: ${ownerName}\nNotes: ${event.notes || 'None'}`;
      
      if (event.owner === 'shared') {
        primaryColor = '#06b6d4'; // teal group color
        ownerName = 'Shared';
        eventCard.style.background = 'rgba(6, 182, 212, 0.15)';
        eventCard.style.borderLeftColor = '#22d3ee';
        eventCard.style.borderColor = 'rgba(6, 182, 212, 0.4)';
      } else if (event.owner !== 'user') {
        const friend = state.friends[event.owner];
        primaryColor = friend ? friend.color : '#64748b';
        ownerName = friend ? friend.name.split(' ')[0] : 'Friend';
        eventCard.style.background = `${primaryColor}22`; // 22 is transparency
        eventCard.style.borderLeftColor = primaryColor;
        eventCard.style.borderColor = `${primaryColor}44`;
      } else {
        // User Aarav (Subject to privacy level changes for friends preview simulation)
        if (state.privacyLevel === 'freebusy') {
          displayTitle = 'Busy 🔒';
          hoverTitle = `Busy\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\n(Details hidden from friends)`;
          eventCard.style.background = 'rgba(100, 116, 139, 0.1)';
          eventCard.style.borderColor = 'rgba(100, 116, 139, 0.3)';
          eventCard.style.borderLeftColor = '#64748b';
          primaryColor = '#64748b';
        } else if (state.privacyLevel === 'private') {
          displayTitle = 'Private Slot 👁️‍🗨️';
          hoverTitle = `Private Slot\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\n(Hidden from friends completely)`;
          eventCard.style.background = 'rgba(239, 68, 68, 0.05)';
          eventCard.style.borderColor = 'rgba(239, 68, 68, 0.15)';
          eventCard.style.borderLeftColor = '#ef4444';
          primaryColor = '#ef4444';
        } else {
          eventCard.style.background = 'rgba(59, 130, 246, 0.15)';
          eventCard.style.borderLeftColor = '#3b82f6';
          eventCard.style.borderColor = 'rgba(59, 130, 246, 0.4)';
        }
      }

      const visiblePeriods = getVisibleDisplayPeriodsForEvent(event);
      const todayKeyForLive = formatDateKey(new Date());
      const activeLivePeriod = event.displayDate === todayKeyForLive ? findActivePeriod(visiblePeriods) : null;

      eventCard.innerHTML = `
        <span class="event-title">${displayTitle}</span>
        <span class="event-time">${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)}</span>
        <span class="event-owner" style="color: ${primaryColor}">${ownerName}</span>
      `;

      if (visiblePeriods.length > 0 && height >= 75) {
        const periodsBox = document.createElement('div');
        periodsBox.className = 'event-card-periods';
        const maxInline = Math.max(1, Math.min(visiblePeriods.length, Math.floor((height - 52) / 22)));
        visiblePeriods.slice(0, maxInline).forEach((period) => {
          const row = document.createElement('div');
          const isLive = activeLivePeriod && activeLivePeriod.id === period.id && activeLivePeriod.startTime === period.startTime;
          row.className = `event-card-period-row${isLive ? ' is-live' : ''}`;

          const labelSpan = document.createElement('span');
          labelSpan.textContent = period.title;

          const timeSpan = document.createElement('span');
          timeSpan.className = 'event-card-period-time';
          timeSpan.textContent = minutesToTwelveHourStr(timeToMinutes(period.startTime));

          row.append(labelSpan, timeSpan);
          periodsBox.appendChild(row);
        });

        if (visiblePeriods.length > maxInline) {
          const moreRow = document.createElement('div');
          moreRow.className = 'event-card-period-row';
          moreRow.textContent = `+${visiblePeriods.length - maxInline} more period${visiblePeriods.length - maxInline === 1 ? '' : 's'}`;
          periodsBox.appendChild(moreRow);
        }

        eventCard.appendChild(periodsBox);
      }
      
      // Hover event detailing
      eventCard.title = hoverTitle;
      
      // Manage events on click via custom Event Action Modal
      eventCard.addEventListener('click', (e) => {
        e.stopPropagation();
        openEventActionModal(event, ownerName, displayTitle, DAY_NAMES[d], startMin, endMin);
      });

      dayColumn.appendChild(eventCard);
    });

    // 2. Render Common Free Slots (Highlight Overlaps overlay)
    // Only highlight if common highlighting is active AND we have friends selected
    if (state.highlightCommonFree && state.selectedFriends.length > 0) {
      let dayCommonSlots = calculateCommonFreeSlots(state.durationMinutes)
        .map(slotToDisplay)
        .filter(s => s.dayIndex === d);
        
      // Filter out past slots in active timezone
      const nowForCommon = getNowInTimezone(state.timezone);
      if (columnDateKey < nowForCommon.dateKey) {
        dayCommonSlots = [];
      } else if (columnDateKey === nowForCommon.dateKey) {
        dayCommonSlots = dayCommonSlots.filter(slot => slot.start >= nowForCommon.minutes);
      }
      
      dayCommonSlots.forEach(slot => {
        const slotDiv = document.createElement('div');
        slotDiv.className = 'common-free-slot';
        
        const topOffset = slot.start;
        const height = slot.end - slot.start;
        
        slotDiv.style.top = `${topOffset}px`;
        slotDiv.style.height = `${height}px`;
        
        slotDiv.innerHTML = `
          <div class="common-free-slot-label">
            <i data-lucide="sparkles"></i> Everyone Free
          </div>
          <div class="common-free-slot-action">Click to Book</div>
        `;
        
        // Clicking open slot prefills booking modal
        slotDiv.addEventListener('click', (e) => {
          e.stopPropagation();
          const startTimeStr = minutesToTimeStr(slot.start);
          const endTimeStr = minutesToTimeStr(slot.start + state.durationMinutes);
          // slot is already converted to display time, so slot.dayIndex represents display day
          openBookingModal(slot.dayIndex, startTimeStr, endTimeStr);
        });
        
        dayColumn.appendChild(slotDiv);
      });
    }

    // 3. Render Live Real-Time Current Time Line on Today's Column
    const nowDisplay = getNowInTimezone(state.timezone);
    if (columnDateKey === nowDisplay.dateKey) {
      const nowLine = document.createElement('div');
      nowLine.className = 'current-time-line';
      nowLine.id = 'currentTimeLine';
      nowLine.style.top = `${nowDisplay.minutes}px`;
      nowLine.title = `Current time: ${minutesToTwelveHourStr(nowDisplay.minutes)} (${state.timezone})`;
      dayColumn.appendChild(nowLine);
    }

    daysColumnsWrapper.appendChild(dayColumn);
  }
  
  updateDayHeaderEventIndicators();
  if (typeof updateMobileActiveDay === 'function') {
    updateMobileActiveDay();
  }
  
  reloadIcons();
}

function renderMonthView() {
  const monthContainer = document.getElementById('monthGridContainer');
  if (!monthContainer) return;
  
  monthContainer.innerHTML = '';
  
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  
  const activeYear = state.currentWeekStart.getFullYear();
  const activeMonth = state.currentWeekStart.getMonth();
  
  // Create header cells for Mon-Sun
  DAY_NAMES.forEach(dayName => {
    const headerCell = document.createElement('div');
    headerCell.className = 'month-header-cell';
    headerCell.textContent = dayName.substring(0, 3);
    monthContainer.appendChild(headerCell);
  });
  
  // Calculate grid start date (Monday of the first week of the month)
  const firstDayOfMonth = new Date(activeYear, activeMonth, 1);
  let firstDayOffset = firstDayOfMonth.getDay() - 1; // 0 for Mon, 6 for Sun
  if (firstDayOffset === -1) firstDayOffset = 6;
  
  const gridStartDate = new Date(firstDayOfMonth);
  gridStartDate.setDate(gridStartDate.getDate() - firstDayOffset);
  
  // Define active week start/end dates
  const activeWeekStart = new Date(state.currentWeekStart);
  activeWeekStart.setHours(0, 0, 0, 0);
  const activeWeekEnd = new Date(activeWeekStart);
  activeWeekEnd.setDate(activeWeekEnd.getDate() + 6);
  activeWeekEnd.setHours(23, 59, 59, 999);
  
  // Render 42 day cells (6 rows * 7 columns)
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStartDate);
    cellDate.setDate(cellDate.getDate() + i);
    cellDate.setHours(0, 0, 0, 0);
    
    const dayCell = document.createElement('div');
    dayCell.className = 'month-day-cell';
    
    // Check if other month
    if (cellDate.getMonth() !== activeMonth) {
      dayCell.classList.add('other-month');
    }
    
    // Check if today
    if (cellDate.getTime() === todayStart.getTime()) {
      dayCell.classList.add('is-today');
    }
    
    // Check if active week
    const isInActiveWeek = cellDate.getTime() >= activeWeekStart.getTime() && cellDate.getTime() <= activeWeekEnd.getTime();
    if (isInActiveWeek) {
      dayCell.classList.add('active-week');
    }
    
    // Day number
    const dayNumber = document.createElement('span');
    dayNumber.className = 'month-day-number';
    dayNumber.textContent = cellDate.getDate();
    dayCell.appendChild(dayNumber);
    
    // Events list container
    const eventsList = document.createElement('div');
    eventsList.className = 'month-events-list';
    dayCell.appendChild(eventsList);
    
    // Match events strictly by this cell's exact calendar date (YYYY-MM-DD)
    const cellDateKey = formatDateKey(cellDate);
    const cellDayIndex = getWeekdayIndexFromDateKey(cellDateKey);
    const dayEvents = state.events.map(event => {
      const display = gmtEventToDisplay(event.eventDate, event.dayIndex, event.startTime, event.endTime, state.timezone);
      return {
        ...event,
        displayDate: display.eventDate,
        displayDayIndex: display.dayIndex,
        displayStartTime: display.startTime,
        displayEndTime: display.endTime
      };
    }).filter(event => {
      if (event.displayDate !== cellDateKey) return false;
      if (event.owner === 'user') return true;
      if (event.owner === 'shared') return true;
      if (state.selectedFriends.includes(event.owner)) return true;
      return false;
    });
    
    // Sort dayEvents by start time
    dayEvents.sort((a, b) => timeToMinutes(a.displayStartTime) - timeToMinutes(b.displayStartTime));
    
    // Render at most 3 events, and "+X more" if exceeded
    const maxPills = 3;
    dayEvents.slice(0, maxPills).forEach(event => {
      const startMin = timeToMinutes(event.displayStartTime);
      const endMin = timeToMinutes(event.displayEndTime);
      
      let primaryColor = '#3b82f6';
      let ownerName = state.username.split(' ')[0];
      let displayTitle = event.title;
      let hoverTitle = `${event.title}\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\nOwner: ${ownerName}\nNotes: ${event.notes || 'None'}`;
      
      const pill = document.createElement('div');
      pill.className = `month-event-pill ${event.category || 'hangout'}`;
      
      if (event.owner === 'shared') {
        primaryColor = '#06b6d4';
        ownerName = 'Shared';
        pill.style.background = 'rgba(6, 182, 212, 0.15)';
        pill.style.borderLeftColor = '#22d3ee';
      } else if (event.owner !== 'user') {
        const friend = state.friends[event.owner];
        primaryColor = friend ? friend.color : '#64748b';
        ownerName = friend ? friend.name.split(' ')[0] : 'Friend';
        pill.style.background = `${primaryColor}22`;
        pill.style.borderLeftColor = primaryColor;
      } else {
        if (state.privacyLevel === 'freebusy') {
          displayTitle = 'Busy 🔒';
          hoverTitle = `Busy\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\n(Details hidden from friends)`;
          pill.style.background = 'rgba(100, 116, 139, 0.1)';
          pill.style.borderLeftColor = '#64748b';
          primaryColor = '#64748b';
        } else if (state.privacyLevel === 'private') {
          displayTitle = 'Private Slot 👁️‍🗨️';
          hoverTitle = `Private Slot\nTime: ${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)} (${state.timezone})\n(Hidden from friends completely)`;
          pill.style.background = 'rgba(239, 68, 68, 0.05)';
          pill.style.borderLeftColor = '#ef4444';
          primaryColor = '#ef4444';
        } else {
          pill.style.background = 'rgba(59, 130, 246, 0.15)';
          pill.style.borderLeftColor = '#3b82f6';
        }
      }
      
      pill.innerHTML = `
        <span style="font-weight: 700; color: ${primaryColor}">${minutesToTwelveHourStr(startMin).split(' ')[0]}</span> ${displayTitle}
      `;
      pill.title = hoverTitle;
      
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        openEventActionModal(event, ownerName, displayTitle, DAY_NAMES[cellDayIndex], startMin, endMin);
      });
      
      eventsList.appendChild(pill);
    });
    
    if (dayEvents.length > maxPills) {
      const moreBadge = document.createElement('span');
      moreBadge.className = 'month-more-badge';
      moreBadge.textContent = `+${dayEvents.length - maxPills} more`;
      eventsList.appendChild(moreBadge);
    }
    
    // Day cell click logic
    dayCell.addEventListener('click', () => {
      if (!isInActiveWeek) {
        // Switch the active week to the week containing cellDate
        const clickedMonday = new Date(cellDate);
        let dayOffset = clickedMonday.getDay() - 1; // 0 for Mon, 6 for Sun
        if (dayOffset === -1) dayOffset = 6;
        clickedMonday.setDate(clickedMonday.getDate() - dayOffset);
        
        state.currentWeekStart = clickedMonday;
        renderCalendarHeader();
        renderCalendar();
        updateSmartSuggestions();
        showToast(`Switched active week to start on ${clickedMonday.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
      } else {
        // In active week, open booking modal for this exact date
        openBookingModal(cellDayIndex, '09:00', '10:00', null, cellDateKey);
      }
    });
    
    monthContainer.appendChild(dayCell);
  }
  
  reloadIcons();
}

function renderCalendar() {
  if (state.activeView === 'month') {
    renderMonthView();
  } else {
    renderWeekView();
  }

  const calendarUrl = createCalendarUrl(
    window.location.href,
    state.currentWeekStart,
    state.activeView
  );
  window.history.replaceState(window.history.state, '', calendarUrl.href);
}

// Populate the right side smart scheduler suggestion list
function updateSmartSuggestions() {
  suggestionsList.innerHTML = '';
  
  if (state.selectedFriends.length === 0) {
    suggestionsList.innerHTML = `
      <div class="no-selections">
        Select friends in the sidebar to calculate common free slots
      </div>
    `;
    return;
  }
  
  const duration = state.durationMinutes;
  let commonSlots = calculateCommonFreeSlots(duration).map(slotToDisplay);
  
  // Filter out past slots in active timezone
  const nowDisplay = getNowInTimezone(state.timezone);
  
  commonSlots = commonSlots.filter(slot => {
    const slotDateKey = getDateKeyForWeekDay(state.currentWeekStart, slot.dayIndex);
    
    if (slotDateKey < nowDisplay.dateKey) {
      return false;
    }
    if (slotDateKey === nowDisplay.dateKey) {
      return slot.start >= nowDisplay.minutes;
    }
    return true;
  });
  
  if (commonSlots.length === 0) {
    suggestionsList.innerHTML = `
      <div class="no-selections" style="color: var(--color-busy); border-color: rgba(239, 68, 68, 0.2)">
        <i data-lucide="alert-circle" style="margin-bottom: 4px;"></i>
        No common slots found for ${duration} mins. Try selecting fewer friends or changing duration.
      </div>
    `;
    reloadIcons();
    return;
  }

  // Sort slots: prioritizes mid-days over early mornings or late evenings
  // Take top 4 suggestions
  const sortedSlots = commonSlots.sort((a, b) => {
    // Score based on daily ideal time (e.g. 11am to 3pm is preferred)
    const idealTime = 720; // 12:00 PM
    const aDist = Math.abs(a.start - idealTime);
    const bDist = Math.abs(b.start - idealTime);
    return aDist - bDist;
  }).slice(0, 4);

  sortedSlots.forEach(slot => {
    const card = document.createElement('div');
    card.className = 'suggestion-card';
    
    const dayName = DAY_NAMES[slot.dayIndex];
    const dateFormatted = getDateOfIndex(slot.dayIndex).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const timeRangeStr = `${minutesToTwelveHourStr(slot.start)} - ${minutesToTwelveHourStr(slot.start + duration)}`;
    
    card.innerHTML = `
      <div class="suggestion-info">
        <span class="suggestion-time">${timeRangeStr}</span>
        <span class="suggestion-date">${dayName}, ${dateFormatted}</span>
        <span class="suggestion-tag">Everyone Free</span>
      </div>
      <div class="suggestion-book-icon">
        <i data-lucide="plus"></i>
      </div>
    `;
    
    // Clicking card triggers booking modal
    card.addEventListener('click', () => {
      const startTimeStr = minutesToTimeStr(slot.start);
      const endTimeStr = minutesToTimeStr(slot.start + duration);
      openBookingModal(slot.dayIndex, startTimeStr, endTimeStr);
    });
    
    suggestionsList.appendChild(card);
  });
  
  reloadIcons();
}

// Populate the right side shared plans list
function renderSharedEventsWidget() {
  sharedEventsList.innerHTML = '';
  
  const sharedEvents = state.events.filter(e => e.owner === 'shared');
  
  if (sharedEvents.length === 0) {
    sharedEventsList.innerHTML = `
      <div class="no-selections">No group plans booked yet. Try scheduling one!</div>
    `;
    return;
  }
  
  sharedEvents.forEach(event => {
    const item = document.createElement('div');
    item.className = 'shared-event-item';
    
    // Shift from GMT to display with exact date
    const display = gmtEventToDisplay(event.eventDate, event.dayIndex, event.startTime, event.endTime, state.timezone);
    const displayDateObj = parseDateKey(display.eventDate) || getDateOfIndex(display.dayIndex);
    
    const dayName = DAY_NAMES[display.dayIndex];
    const dateStr = displayDateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const startMin = timeToMinutes(display.startTime);
    const endMin = timeToMinutes(display.endTime);
    
    // Icon category maps
    const emojis = { hangout: '🍿', study: '📚', dinner: '🍔', sports: '⚽', gaming: '🎮' };
    const emoji = emojis[event.category] || '🍿';
    
    let dotsHtml = '<span class="mini-attendee-dot" style="background-color: #3b82f6" title="You"></span>';
    const participantIds = new Set(event.attendees || []);
    if (event.userId && event.userId !== state.userId) {
      participantIds.add(event.userId);
    }
    participantIds.forEach(fid => {
      if (fid === state.userId) return;
      const f = state.friends[fid];
      if (f) {
        dotsHtml += `<span class="mini-attendee-dot" style="background-color: ${f.color}" title="${f.name}"></span>`;
      }
    });

    item.innerHTML = `
      <div class="shared-event-icon-box ${event.category}">
        ${emoji}
      </div>
      <div class="shared-event-details">
        <span class="shared-event-name">${event.title}</span>
        <span class="shared-event-time">${dayName}, ${dateStr} at ${minutesToTwelveHourStr(startMin)}</span>
        <div class="shared-event-attendees">
          ${dotsHtml}
        </div>
      </div>
    `;
    
    sharedEventsList.appendChild(item);
  });
}

// -------------------------------------------------------------
// 6. MODAL INTERACTION CONTROLS
// -------------------------------------------------------------

// Open/Close Event Action Modal
function openEventActionModal(event, ownerName, displayTitle, displayDayName, startMin, endMin) {
  const modalTitle = document.getElementById('eventActionModalTitle');
  const badge = document.getElementById('eventActionCategoryBadge');
  const owner = document.getElementById('eventActionOwner');
  const titleText = document.getElementById('eventActionTitleText');
  const timeText = document.getElementById('eventActionTimeText');
  const notesText = document.getElementById('eventActionNotesText');
  
  const copyBtn = document.getElementById('eventActionCopyBtn');
  const cancelSharedBtn = document.getElementById('eventActionCancelSharedBtn');
  const deleteBtn = document.getElementById('eventActionDeleteBtn');
  const editBtn = document.getElementById('eventActionEditBtn');
  
  if (modalTitle) modalTitle.textContent = event.owner === 'user' ? 'Manage Personal Slot' : (event.owner === 'shared' ? 'Manage Shared Event' : 'Event Details');
  if (badge) {
    badge.textContent = event.category || 'Busy';
    badge.className = `badge ${event.category || 'hangout'}`;
  }
  if (owner) owner.textContent = ownerName;
  if (titleText) titleText.textContent = displayTitle;
  if (timeText) {
    const timeStr = `${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)}`;
    timeText.innerHTML = `<i data-lucide="clock" style="width: 14px; height: 14px; color: var(--accent-primary);"></i> <span>${displayDayName}, ${timeStr}</span>`;
  }
  if (notesText) {
    if (event.notes) {
      notesText.textContent = event.notes;
      notesText.style.display = 'block';
    } else {
      notesText.style.display = 'none';
    }
  }

  // Render Premium Blocked-Time Period Schedule (Premium-to-Premium only)
  const periodsSection = document.getElementById('eventActionPeriodsSection');
  const periodsList = document.getElementById('eventActionPeriodsList');
  if (periodsSection && periodsList) {
    periodsList.replaceChildren();
    const visiblePeriods = getVisibleDisplayPeriodsForEvent(event);
    const eventDisplay = gmtEventToDisplay(event.eventDate, event.dayIndex, event.startTime, event.endTime, state.timezone);
    const isTodayEvent = eventDisplay.eventDate === formatDateKey(new Date());
    const livePeriod = isTodayEvent ? findActivePeriod(visiblePeriods) : null;

    if (visiblePeriods.length > 0) {
      periodsSection.style.display = 'flex';
      visiblePeriods.forEach((period) => {
        const item = document.createElement('div');
        const isLive = livePeriod && livePeriod.startTime === period.startTime && livePeriod.title === period.title;
        item.className = `event-action-period-item${isLive ? ' is-live' : ''}`;

        const left = document.createElement('div');
        const titleEl = document.createElement('strong');
        titleEl.textContent = period.title;
        left.appendChild(titleEl);
        if (isLive) {
          const liveBadge = document.createElement('span');
          liveBadge.className = 'event-action-period-live-pill';
          liveBadge.textContent = 'NOW';
          left.appendChild(liveBadge);
        }

        const timeEl = document.createElement('span');
        timeEl.style.color = 'var(--text-secondary)';
        timeEl.style.fontSize = '11px';
        timeEl.textContent = `${minutesToTwelveHourStr(timeToMinutes(period.startTime))} – ${minutesToTwelveHourStr(timeToMinutes(period.endTime))}`;

        item.append(left, timeEl);
        periodsList.appendChild(item);
      });
    } else if (event.owner === 'user' && !isCurrentUserPremium() && state.subscription) {
      periodsSection.style.display = 'flex';
      const lockedNote = document.createElement('div');
      lockedNote.className = 'periods-locked-banner';
      lockedNote.innerHTML = '<span>Renew ArcTime Premium (£5/mo) to view &amp; edit saved period schedules.</span>';
      const renewBtn = document.createElement('button');
      renewBtn.type = 'button';
      renewBtn.className = 'periods-upgrade-link';
      renewBtn.textContent = 'Renew';
      renewBtn.addEventListener('click', () => {
        closeEventActionModal();
        openPremiumView();
      });
      lockedNote.appendChild(renewBtn);
      periodsList.appendChild(lockedNote);
    } else {
      periodsSection.style.display = 'none';
    }
  }
  
  // Set up button visibilities & handlers
  if (event.owner === 'user') {
    if (editBtn) {
      editBtn.style.display = 'flex';
      editBtn.onclick = () => {
        openBookingModal(event.dayIndex, event.startTime, event.endTime, event);
        closeEventActionModal();
      };
    }
    copyBtn.style.display = 'flex';
    cancelSharedBtn.style.display = 'none';
    deleteBtn.style.display = 'flex';
    
    // Copy button handler
    copyBtn.onclick = () => {
      state.copiedEvent = {
        title: event.title,
        startTime: event.startTime,
        endTime: event.endTime,
        category: event.category,
        notes: event.notes,
        owner: event.owner
      };
      localStorage.setItem('arctime_copied_event', JSON.stringify(state.copiedEvent));
      updateClipboardBanner();
      showToast(`Copied "${event.title}"! Click any empty day space to paste it.`);
      closeEventActionModal();
    };
    
    // Delete button handler (Supabase-backed)
    deleteBtn.onclick = async () => {
      const { error } = await arctimeDeleteEvent(event.id);
      if (error) {
        console.error('Failed to delete event from Supabase:', error);
        showToast('Failed to delete event: ' + error.message, 'info');
        return;
      }
      state.events = state.events.filter(ev => ev.id !== event.id);
      syncQuickBusyStatusUI();
      addNotification('Slot Removed', `Removed personal slot: "${event.title}"`, 'info');
      renderCalendar();
      updateSmartSuggestions();
      closeEventActionModal();
    };
  } else if (event.owner === 'shared') {
    if (editBtn) {
      editBtn.style.display = 'flex';
      editBtn.onclick = () => {
        openBookingModal(event.dayIndex, event.startTime, event.endTime, event);
        closeEventActionModal();
      };
    }
    copyBtn.style.display = 'none';
    cancelSharedBtn.style.display = 'flex';
    deleteBtn.style.display = 'none';
    
    // Cancel shared button handler (Supabase-backed)
    cancelSharedBtn.onclick = async () => {
      const { error } = await arctimeDeleteEvent(event.id);
      if (error) {
        console.error('Failed to cancel event from Supabase:', error);
        showToast('Failed to cancel event: ' + error.message, 'info');
        return;
      }
      state.events = state.events.filter(ev => ev.id !== event.id);
      addNotification('Event Cancelled', `Cancelled shared event: ${event.title}`, 'warning');
      renderCalendar();
      renderSharedEventsWidget();
      updateSmartSuggestions();
      closeEventActionModal();
    };
  } else {
    // Friend's busy slot (Read-Only)
    if (editBtn) editBtn.style.display = 'none';
    copyBtn.style.display = 'none';
    cancelSharedBtn.style.display = 'none';
    deleteBtn.style.display = 'none';
  }
  
  reloadIcons();
  eventActionModal.classList.add('open');
}

function closeEventActionModal() {
  eventActionModal.classList.remove('open');
}

// Open/Close Paste Action Modal
function openPasteActionModal(title, timeStr, dayName, onConfirm, onNew) {
  const slotTitleEl = document.getElementById('pasteActionSlotTitle');
  const timeTextEl = document.getElementById('pasteActionTimeText');
  const confirmBtn = document.getElementById('pasteActionConfirmBtn');
  const newBtn = document.getElementById('pasteActionNewBtn');
  
  if (slotTitleEl) slotTitleEl.textContent = title;
  if (timeTextEl) timeTextEl.textContent = `Target time: ${timeStr} (${dayName})`;
  
  confirmBtn.onclick = () => {
    onConfirm();
    closePasteActionModal();
  };
  
  newBtn.onclick = () => {
    onNew();
    closePasteActionModal();
  };
  
  pasteActionModal.classList.add('open');
}

function closePasteActionModal() {
  pasteActionModal.classList.remove('open');
}

function addPeriodEditorRow(initial = {}) {
  const editor = document.getElementById('eventPeriodsEditor');
  if (!editor) return;

  const fallbackStart = document.getElementById('eventStartTime')?.value || '09:00';
  const durationVal = parseInt(document.getElementById('eventDuration')?.value || '60', 10);
  const lastRowEnd = editor.lastElementChild?.querySelector('input[data-field="endTime"]')?.value;
  const startVal = initial.startTime || lastRowEnd || fallbackStart;
  const startMins = timeToMinutes(startVal);
  const parentEndMins = Math.min(1440, timeToMinutes(fallbackStart) + (Number.isFinite(durationVal) ? durationVal : 60));
  const defaultEndMins = Math.min(parentEndMins, startMins + 60);
  const endVal = initial.endTime || minutesToTimeStr(defaultEndMins > startMins ? defaultEndMins : Math.min(1440, startMins + 30));

  const row = document.createElement('div');
  row.className = 'period-editor-row';

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.dataset.field = 'title';
  titleInput.placeholder = 'Subject / period (e.g. Maths)';
  titleInput.maxLength = 100;
  titleInput.value = initial.title || '';

  const startInput = document.createElement('input');
  startInput.type = 'time';
  startInput.dataset.field = 'startTime';
  startInput.value = startVal;

  const endInput = document.createElement('input');
  endInput.type = 'time';
  endInput.dataset.field = 'endTime';
  endInput.value = endVal;

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'period-remove-btn';
  removeBtn.title = 'Remove period';
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', () => row.remove());

  row.append(titleInput, startInput, endInput, removeBtn);
  editor.appendChild(row);
}

function collectPeriodEditorRows() {
  const editor = document.getElementById('eventPeriodsEditor');
  if (!editor) return [];
  const rows = [];
  editor.querySelectorAll('.period-editor-row').forEach((row) => {
    const title = row.querySelector('input[data-field="title"]')?.value?.trim() || '';
    const startTime = row.querySelector('input[data-field="startTime"]')?.value || '';
    const endTime = row.querySelector('input[data-field="endTime"]')?.value || '';
    if (!title && !startTime && !endTime) return;
    rows.push({ title, startTime, endTime });
  });
  return rows;
}

function renderBookingPeriodsSection(eventType, existingPeriods = []) {
  const group = document.getElementById('eventPeriodsGroup');
  const addBtn = document.getElementById('addPeriodRowBtn');
  const editor = document.getElementById('eventPeriodsEditor');
  const locked = document.getElementById('eventPeriodsLockedBanner');
  if (!group || !addBtn || !editor || !locked) return;

  if (eventType !== 'personal') {
    group.style.display = 'none';
    return;
  }

  group.style.display = 'flex';
  editor.replaceChildren();

  if (isCurrentUserPremium()) {
    addBtn.style.display = 'inline-flex';
    editor.style.display = 'flex';
    locked.style.display = 'none';
    const displayPeriods = convertPeriodsToDisplay(existingPeriods, state.timezone);
    displayPeriods.forEach((p) => addPeriodEditorRow(p));
  } else {
    addBtn.style.display = 'none';
    editor.style.display = 'none';
    locked.style.display = 'flex';
  }
}

function openBookingModal(dayIndex, startTimeStr = '12:00', endTimeStr = '13:00', editingEvent = null, targetDateKey = null) {
  state.editingEventId = editingEvent ? editingEvent.id : null;
  
  const modalTitleEl = document.querySelector('#bookingModal .modal-header h3');
  const submitBtnEl = document.getElementById('submitBookingBtn');
  
  let targetDayIndex = dayIndex;
  let targetStartTime = startTimeStr;
  let targetEndTime = endTimeStr;
  let resolvedDateKey = targetDateKey || getDateKeyForWeekDay(state.currentWeekStart, targetDayIndex);
  
  if (editingEvent) {
    if (modalTitleEl) modalTitleEl.textContent = editingEvent.owner === 'user' ? 'Edit Personal Slot' : 'Edit Group Activity';
    if (submitBtnEl) submitBtnEl.textContent = 'Save Changes';
    
    // Convert GMT event date & times to active display timezone
    const display = gmtEventToDisplay(
      editingEvent.eventDate,
      editingEvent.dayIndex,
      editingEvent.startTime,
      editingEvent.endTime,
      state.timezone
    );
    
    targetDayIndex = display.dayIndex;
    targetStartTime = display.startTime;
    targetEndTime = display.endTime;
    if (display.eventDate) resolvedDateKey = display.eventDate;
    
    document.getElementById('eventTitle').value = editingEvent.title;
    document.getElementById('eventCategory').value = editingEvent.category || 'Busy';
    document.getElementById('eventNotes').value = editingEvent.notes || '';
    
    // Set type radios
    const typeValue = editingEvent.owner === 'user' ? 'personal' : 'group';
    const typeRadio = document.querySelector(`input[name="eventType"][value="${typeValue}"]`);
    if (typeRadio) {
      typeRadio.checked = true;
      typeRadio.dispatchEvent(new Event('change'));
    }
  } else {
    if (modalTitleEl) modalTitleEl.textContent = 'Book Group Activity';
    if (submitBtnEl) submitBtnEl.textContent = 'Create Shared Event';
    
    document.getElementById('eventTitle').value = '';
    document.getElementById('eventCategory').value = 'Busy';
    document.getElementById('eventNotes').value = '';
    
    // Default event type to Personal
    const personalRadio = document.querySelector('input[name="eventType"][value="personal"]');
    if (personalRadio) {
      personalRadio.checked = true;
      personalRadio.dispatchEvent(new Event('change'));
    }
  }

  // Single-date booking: hide multi-weekday selector so slots only apply to the exact chosen date
  const repeatGroup = document.getElementById('daySelectorGroup');
  if (repeatGroup) repeatGroup.style.display = 'none';

  document.getElementById('eventDate').value = resolvedDateKey;
  document.getElementById('eventStartTime').value = targetStartTime;
  
  const startMin = timeToMinutes(targetStartTime);
  const endMin = timeToMinutes(targetEndTime);
  let diff = endMin - startMin;
  if (diff < 0) diff += 1440;
  
  document.getElementById('eventDuration').value = diff > 0 ? diff.toString() : '60';
  const activeTypeValue = document.querySelector('input[name="eventType"]:checked')?.value || 'personal';
  renderBookingPeriodsSection(activeTypeValue, editingEvent?.periods || []);
  
  // Populate checkbox list inside the booking modal
  modalFriendsCheckboxContainer.innerHTML = '';
  Object.values(state.friends).forEach(friend => {
    const isChecked = editingEvent
      ? (editingEvent.attendees || []).includes(friend.id)
      : state.selectedFriends.includes(friend.id);
      
    const label = document.createElement('label');
    label.className = 'friend-checkbox-label';
    label.innerHTML = `
      <input type="checkbox" name="invitedFriend" value="${friend.id}" ${isChecked ? 'checked' : ''}>
      <span style="color: ${friend.color}">●</span> ${friend.name}
    `;
    modalFriendsCheckboxContainer.appendChild(label);
  });
  
  bookingModal.classList.add('open');
}

function closeBookingModal() {
  state.editingEventId = null;
  bookingModal.classList.remove('open');
}

// -------------------------------------------------------------
// 7. EVENT LISTENERS & FORM SUBMISSIONS
// -------------------------------------------------------------

// Booking Submit Form (Supabase-backed)
bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  if (!state.userId) {
    showToast('You must be signed in to create events', 'info');
    return;
  }
  
  const eventType = document.querySelector('input[name="eventType"]:checked').value;
  
  const title = document.getElementById('eventTitle').value.trim();
  const rawDate = document.getElementById('eventDate').value;
  const startTimeStr = document.getElementById('eventStartTime').value;
  const duration = parseInt(document.getElementById('eventDuration').value, 10);
  const category = document.getElementById('eventCategory').value;
  const notes = document.getElementById('eventNotes').value.trim();
  
  // Gather checked invitees
  const checkboxes = document.querySelectorAll('input[name="invitedFriend"]:checked');
  const invitees = Array.from(checkboxes).map(cb => cb.value);

  const selectedDate = parseDateKey(rawDate);
  if (!selectedDate) {
    showToast('Please select a valid date!', 'info');
    return;
  }
  const selectedDateKey = formatDateKey(selectedDate);

  // Prevent booking events in the past (checked in active timezone)
  if (isDateTimeInPast(selectedDateKey, startTimeStr, new Date(), state.timezone)) {
    showToast('Cannot book slots in the past!', 'info');
    return;
  }

  const gmtDateTime = displayDateTimeToGmt(selectedDateKey, startTimeStr, state.timezone);
  const gmtEventDate = gmtDateTime.eventDate;
  const gmtDayIndex = gmtDateTime.dayIndex;
  const gmtStartTime = gmtDateTime.timeStr;

  const startMinGmt = timeToMinutes(gmtStartTime);
  const endMinGmt = startMinGmt + duration;
  const gmtEndTime = minutesToTimeStr(endMinGmt);

  if (endMinGmt > 1440) {
    showToast('Activity must finish before midnight!', 'info');
    return;
  }

  // Validate Premium blocked-time periods (in display timezone) before saving
  let validatedGmtPeriods = null;
  if (eventType === 'personal' && isCurrentUserPremium()) {
    const rawPeriods = collectPeriodEditorRows();
    const displayEndTime = minutesToTimeStr(Math.min(1440, timeToMinutes(startTimeStr) + duration));
    if (rawPeriods.length > 0) {
      const check = validateEventPeriods(rawPeriods, startTimeStr, displayEndTime);
      if (!check.valid) {
        showToast(check.errors[0], 'info');
        return;
      }
      validatedGmtPeriods = convertPeriodsToGmt(check.periods, state.timezone);
    } else {
      validatedGmtPeriods = [];
    }
  }
  
  // EDIT: update existing event (pinned strictly to the single chosen date)
  if (state.editingEventId) {
    const { error: updateError } = await arctimeUpdateEvent(state.editingEventId, {
      title,
      event_date: gmtEventDate,
      day_index: gmtDayIndex,
      start_time: gmtStartTime,
      end_time: gmtEndTime,
      event_type: eventType,
      category,
      notes
    });
    
    if (updateError) {
      showToast('Failed to update event: ' + updateError.message, 'info');
      return;
    }

    if (validatedGmtPeriods !== null) {
      const { error: periodsErr } = await arctimeReplaceEventPeriods(state.editingEventId, state.userId, validatedGmtPeriods);
      if (periodsErr) {
        showToast('Event updated, but periods failed to save: ' + periodsErr.message, 'info');
      }
    }
    
    await saveEventsToStorage();
    closeBookingModal();
    addNotification('Slot Updated', `Updated details for "${title}"`, 'info');
    renderCalendar();
    renderSharedEventsWidget();
    updateSmartSuggestions();
    return;
  }
  
  // CREATE single event on this exact date only
  const { data: newEvent, error: createError } = await arctimeCreateEvent({
    user_id: state.userId,
    title,
    event_date: gmtEventDate,
    day_index: gmtDayIndex,
    start_time: gmtStartTime,
    end_time: gmtEndTime,
    event_type: eventType,
    category,
    notes
  });
  
  if (createError) {
    showToast('Failed to create event: ' + createError.message, 'info');
    return;
  }
  
  // Add attendees for group events
  if (eventType === 'group' && invitees.length > 0) {
    const { error: attendeeError } = await arctimeAddAttendees(newEvent.id, invitees);
    if (attendeeError) {
      console.error('Failed to add attendees in Supabase:', attendeeError);
      showToast('Warning: Failed to invite friends to group event!', 'info');
    }
  }

  // Save Premium blocked-time periods
  if (eventType === 'personal' && validatedGmtPeriods && validatedGmtPeriods.length > 0 && newEvent?.id) {
    const { error: periodsErr } = await arctimeReplaceEventPeriods(newEvent.id, state.userId, validatedGmtPeriods);
    if (periodsErr) {
      showToast('Blocked slot saved, but periods failed: ' + periodsErr.message, 'info');
    }
  }
  
  await saveEventsToStorage();
  closeBookingModal();
  
  if (eventType === 'personal') {
    addNotification('Calendar Blocked', `Blocked personal busy time on ${selectedDateKey}: "${title}"`, 'warning');
  } else {
    addNotification('Group Plan Booked', `Successfully booked "${title}" on ${selectedDateKey}!`, 'success');
  }
  
  renderCalendar();
  renderSharedEventsWidget();
  updateSmartSuggestions();
});

// Toggle active status for weekday selector buttons in booking modal
document.querySelectorAll('.weekday-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    btn.classList.toggle('active');
  });
});

// Modal close button connections
document.getElementById('openAddFriendModalBtn').addEventListener('click', () => {
  friendsHubOpen = true;
  friendsHubPanel.classList.add('open');
  document.getElementById('closeFriendsHubBtn').style.display = 'flex';
});

document.getElementById('closeBookingModalBtn').addEventListener('click', closeBookingModal);
document.getElementById('cancelBookingBtn').addEventListener('click', closeBookingModal);

// Close modal when clicking backdrop
[bookingModal, addFriendModal].forEach(modal => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.classList.remove('open');
    }
  });
});

// Duration change handler
durationSelect.addEventListener('change', (e) => {
  state.durationMinutes = parseInt(e.target.value, 10);
  updateSmartSuggestions();
  renderCalendar();
});

// Highlight toggler navbar
toggleCommonFreeHighlight.addEventListener('click', () => {
  state.highlightCommonFree = !state.highlightCommonFree;
  
  if (state.highlightCommonFree) {
    toggleCommonFreeHighlight.classList.add('active');
    showToast('Overlaying common free slots on calendar grid');
  } else {
    toggleCommonFreeHighlight.classList.remove('active');
    showToast('Common free slots hidden');
  }
  
  renderCalendar();
});

// Active Scheduler calculation button click trigger
findTimesBtn.addEventListener('click', () => {
  updateSmartSuggestions();
  showToast('Recalculated mutual availability slots!');
});

// Timezone selector handler
timezoneSelect.addEventListener('change', async (e) => {
  const newTz = e.target.value;
  const originalTz = state.timezone;
  state.timezone = newTz;
  
  const { error } = await arctimeUpdateProfile(state.userId, { timezone: newTz });
  if (error) {
    console.error('Failed to save timezone to Supabase:', error);
    showToast('Failed to save timezone preference: ' + error.message, 'info');
    state.timezone = originalTz;
    timezoneSelect.value = originalTz;
  } else {
    addNotification('Timezone Switched', `Active timezone set to ${newTz}`, 'info');
  }
  
  renderCalendarHeader();
  renderCalendar();
  updateSmartSuggestions();
  renderSharedEventsWidget();
});

const QUICK_BUSY_NOTES = 'Quick Busy status block';

function isQuickBusyEvent(event) {
  return Boolean(
    event &&
    event.owner === 'user' &&
    (event.notes === QUICK_BUSY_NOTES || event.id === 'u-busy-temp')
  );
}

function updateUserStatusDot(availability) {
  const statusDot = document.getElementById('userStatusDot');
  if (!statusDot) return;
  const isBusy = availability === 'busy';
  statusDot.classList.toggle('busy', isBusy);
  statusDot.classList.toggle('online', !isBusy);
  statusDot.title = isBusy ? 'Busy' : 'Available';
}

function syncQuickBusyStatusUI() {
  const hasActiveQuickBusy = state.events.some(event =>
    isQuickBusyEvent(event) && isQuickBusyEventActiveNow(event, state.timezone)
  );
  state.userAvailability = hasActiveQuickBusy ? 'busy' : 'free';
  document.querySelectorAll('.status-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.status === state.userAvailability);
  });
  updateUserStatusDot(state.userAvailability);
}

let liveClockTimer = null;
function startLiveClockSync() {
  if (liveClockTimer) clearInterval(liveClockTimer);
  liveClockTimer = setInterval(() => {
    const nowDisplay = getNowInTimezone(state.timezone);
    const nowLine = document.getElementById('currentTimeLine');
    if (nowLine) {
      nowLine.style.top = `${nowDisplay.minutes}px`;
      nowLine.title = `Current time: ${minutesToTwelveHourStr(nowDisplay.minutes)} (${state.timezone})`;
    }
    syncQuickBusyStatusUI();
  }, 30000);
}

// User quick status button controls (persisted to Supabase at your real current time)
document.querySelectorAll('.status-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    if (!state.userId) {
      showToast('You must be signed in to update your availability', 'info');
      return;
    }

    const statusVal = btn.dataset.status;
    document.querySelectorAll('.status-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.userAvailability = statusVal;
    updateUserStatusDot(statusVal);

    let scrollTargetMinutes = null;

    if (statusVal === 'busy') {
      const hasActiveNow = state.events.some(event =>
        isQuickBusyEvent(event) && isQuickBusyEventActiveNow(event, state.timezone)
      );

      if (!hasActiveNow) {
        // Clear any expired past quick-busy blocks so we replace with a fresh live block
        const oldQuickBusy = state.events.filter(ev => isQuickBusyEvent(ev) && ev.id !== 'u-busy-temp');
        for (const oldEv of oldQuickBusy) {
          await arctimeDeleteEvent(oldEv.id);
        }

        const liveWindow = computeQuickBusyWindow(state.timezone, new Date(), 120);
        scrollTargetMinutes = timeToMinutes(liveWindow.displayStartTime);

        const { error: createError } = await arctimeCreateEvent({
          user_id: state.userId,
          title: 'User Blocked Time',
          event_date: liveWindow.eventDate,
          day_index: liveWindow.dayIndex,
          start_time: liveWindow.startTime,
          end_time: liveWindow.endTime,
          event_type: 'personal',
          category: 'Busy',
          notes: QUICK_BUSY_NOTES
        });

        if (createError) {
          showToast('Failed to sync busy block: ' + createError.message, 'info');
          syncQuickBusyStatusUI();
          return;
        }

        const startLabel = minutesToTwelveHourStr(timeToMinutes(liveWindow.displayStartTime));
        const endLabel = minutesToTwelveHourStr(timeToMinutes(liveWindow.displayEndTime));
        await saveEventsToStorage();
        addNotification('My Status: Busy', `Blocked ${startLabel} – ${endLabel} (${state.timezone}) on your calendar.`, 'warning');
      } else {
        scrollTargetMinutes = getNowInTimezone(state.timezone).minutes;
        await saveEventsToStorage();
      }
    } else {
      const quickBusyEvents = state.events.filter(isQuickBusyEvent);
      for (const ev of quickBusyEvents) {
        if (ev.id !== 'u-busy-temp') {
          const { error: deleteError } = await arctimeDeleteEvent(ev.id);
          if (deleteError) {
            showToast('Failed to clear busy block: ' + deleteError.message, 'info');
            syncQuickBusyStatusUI();
            return;
          }
        }
      }
      state.events = state.events.filter(e => e.id !== 'u-busy-temp');
      await saveEventsToStorage();
      addNotification('My Status: Free', 'Status set to AVAILABLE. Cleared blocked slots.', 'success');
    }

    syncQuickBusyStatusUI();
    renderCalendar();
    renderSharedEventsWidget();
    updateSmartSuggestions();

    if (scrollTargetMinutes !== null) {
      const gridScroll = document.querySelector('.calendar-grid-body-scroll');
      if (gridScroll) {
        gridScroll.scrollTop = Math.max(0, scrollTargetMinutes - 60);
      }
    }
  });
});

// Week/Month view switcher controls
function setViewMode(mode) {
  state.activeView = mode;
  
  const weekGridContainer = document.getElementById('weekGridContainer');
  const monthGridContainer = document.getElementById('monthGridContainer');
  
  if (mode === 'week') {
    if (viewWeekBtn) viewWeekBtn.classList.add('active');
    if (viewMonthBtn) viewMonthBtn.classList.remove('active');
    if (weekGridContainer) weekGridContainer.style.display = 'flex';
    if (monthGridContainer) monthGridContainer.style.display = 'none';
  } else {
    if (viewWeekBtn) viewWeekBtn.classList.remove('active');
    if (viewMonthBtn) viewMonthBtn.classList.add('active');
    if (weekGridContainer) weekGridContainer.style.display = 'none';
    if (monthGridContainer) monthGridContainer.style.display = 'grid';
  }
  
  renderCalendarHeader();
  renderCalendar();
}

if (viewWeekBtn && viewMonthBtn) {
  viewWeekBtn.addEventListener('click', () => setViewMode('week'));
  viewMonthBtn.addEventListener('click', () => setViewMode('month'));
  setViewMode(state.activeView);
}

// Navigation switcher controls
prevWeekBtn.addEventListener('click', () => {
  if (state.activeView === 'month') {
    // Subtract 1 month
    const curDate = new Date(state.currentWeekStart);
    curDate.setMonth(curDate.getMonth() - 1);
    // Align to Monday of that week
    let offset = curDate.getDay() - 1;
    if (offset === -1) offset = 6;
    curDate.setDate(curDate.getDate() - offset);
    state.currentWeekStart = curDate;
    
    renderCalendarHeader();
    renderCalendar();
    updateSmartSuggestions();
    showToast('Switched to previous month');
  } else {
    state.currentWeekStart.setDate(state.currentWeekStart.getDate() - 7);
    renderCalendarHeader();
    renderCalendar();
    updateMobileActiveDay({ scrollToEvents: true });
    updateSmartSuggestions();
    showToast('Switched to previous week');
  }
});

nextWeekBtn.addEventListener('click', () => {
  if (state.activeView === 'month') {
    // Add 1 month
    const curDate = new Date(state.currentWeekStart);
    curDate.setMonth(curDate.getMonth() + 1);
    // Align to Monday of that week
    let offset = curDate.getDay() - 1;
    if (offset === -1) offset = 6;
    curDate.setDate(curDate.getDate() - offset);
    state.currentWeekStart = curDate;
    
    renderCalendarHeader();
    renderCalendar();
    updateSmartSuggestions();
    showToast('Switched to next month');
  } else {
    state.currentWeekStart.setDate(state.currentWeekStart.getDate() + 7);
    renderCalendarHeader();
    renderCalendar();
    updateMobileActiveDay({ scrollToEvents: true });
    updateSmartSuggestions();
    showToast('Switched to next week');
  }
});

todayBtn.addEventListener('click', () => {
  const today = new Date();
  const daysSinceMonday = (today.getDay() + 6) % 7;
  today.setDate(today.getDate() - daysSinceMonday);
  today.setHours(0, 0, 0, 0);
  state.currentWeekStart = today;
  if (mobilePresenter) {
    mobilePresenter.state.activeDayIndex = daysSinceMonday;
  }
  renderCalendarHeader();
  renderCalendar();
  updateMobileActiveDay({ scrollToEvents: true });
  updateSmartSuggestions();
  if (state.activeView === 'month') {
    showToast('Centered to current month view');
  } else {
    showToast('Centered to current week view');
  }
});

// -------------------------------------------------------------
// 9. AUTH UI CONTROLS
// -------------------------------------------------------------

const authOverlay = document.getElementById('authOverlay');
const authCard = document.getElementById('authCard');
let pendingVerificationEmail = '';
let resendCooldownTimer = null;
let authNoticePrimaryHandler = null;
let authNoticeSecondaryHandler = null;
let authNoticeSuggestionHandler = null;

function closeAuthNoticeModal() {
  const modal = document.getElementById('authNoticeModal');
  if (modal) modal.style.display = 'none';
  authNoticePrimaryHandler = null;
  authNoticeSecondaryHandler = null;
  authNoticeSuggestionHandler = null;
}

function showAuthNoticeModal({
  variant = 'error',
  title = 'Notice',
  message = '',
  steps = [],
  primaryLabel = 'Got It',
  onPrimary = null,
  secondaryLabel = '',
  onSecondary = null,
  suggestionLabel = '',
  onSuggestion = null
} = {}) {
  const modal = document.getElementById('authNoticeModal');
  if (!modal) return;

  const iconWrap = document.getElementById('authNoticeIconWrap');
  const titleEl = document.getElementById('authNoticeTitle');
  const msgEl = document.getElementById('authNoticeMessage');
  const stepsEl = document.getElementById('authNoticeSteps');
  const suggestionBtn = document.getElementById('authNoticeSuggestionBtn');
  const primaryBtn = document.getElementById('authNoticePrimaryBtn');
  const secondaryBtn = document.getElementById('authNoticeSecondaryBtn');

  if (iconWrap) {
    iconWrap.className = `auth-notice-icon ${variant === 'info' ? 'is-info' : 'is-error'}`;
    iconWrap.innerHTML = `<i data-lucide="${variant === 'info' ? 'mail-check' : 'mail-warning'}"></i>`;
  }
  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;

  if (stepsEl) {
    stepsEl.innerHTML = '';
    if (Array.isArray(steps) && steps.length > 0) {
      steps.forEach((stepText) => {
        const li = document.createElement('li');
        li.textContent = stepText;
        stepsEl.appendChild(li);
      });
      stepsEl.style.display = 'flex';
    } else {
      stepsEl.style.display = 'none';
    }
  }

  authNoticeSuggestionHandler = onSuggestion;
  if (suggestionBtn) {
    if (suggestionLabel) {
      suggestionBtn.textContent = suggestionLabel;
      suggestionBtn.style.display = 'block';
    } else {
      suggestionBtn.style.display = 'none';
    }
  }

  authNoticePrimaryHandler = onPrimary;
  if (primaryBtn) {
    primaryBtn.textContent = primaryLabel || 'Got It';
  }

  authNoticeSecondaryHandler = onSecondary;
  if (secondaryBtn) {
    if (secondaryLabel) {
      secondaryBtn.textContent = secondaryLabel;
      secondaryBtn.style.display = 'block';
    } else {
      secondaryBtn.style.display = 'none';
    }
  }

  modal.style.display = 'flex';
  reloadIcons();
}

function showInvalidEmailPopup(reason, suggestion = '') {
  const signupEmailInput = document.getElementById('signupEmail');
  const focusEmailInput = () => {
    if (signupEmailInput) {
      signupEmailInput.focus();
      signupEmailInput.select();
    }
  };

  showAuthNoticeModal({
    variant: 'error',
    title: 'Email Not Real',
    message: reason || 'That email does not look real. Please type a real email address (like Gmail, Outlook, or iCloud).',
    suggestionLabel: suggestion ? `Use ${suggestion}` : '',
    onSuggestion: suggestion ? () => {
      if (signupEmailInput) {
        signupEmailInput.value = suggestion;
        signupEmailInput.focus();
      }
      const signupErr = document.getElementById('signupError');
      if (signupErr) signupErr.style.display = 'none';
    } : null,
    primaryLabel: 'Type a Real Email',
    onPrimary: focusEmailInput
  });
}

function showCheckEmailPopup(email, { isLoginAttempt = false } = {}) {
  showAuthNoticeModal({
    variant: 'info',
    title: isLoginAttempt ? 'Verify Your Email First' : 'Go Check Your Email!',
    message: isLoginAttempt
      ? `Your account (${email}) isn't verified yet. You need to confirm it in your email before you can sign in.`
      : `We sent a confirmation link to ${email}. Go into your email now to finish creating your account:`,
    steps: [
      'Open your email app (Gmail, Outlook, Apple Mail, etc.).',
      'Find the "Confirm your email address" email (check Spam / Junk if you don\'t see it).',
      'Click the confirmation link inside — it will activate your account and sign you straight into ArcTime.'
    ],
    primaryLabel: "Got It — I'll Check My Email",
    secondaryLabel: isLoginAttempt ? 'Resend Verification Email' : '',
    onSecondary: isLoginAttempt ? () => {
      showVerifyEmailPanel(email);
    } : null
  });
}

const authNoticeModalEl = document.getElementById('authNoticeModal');
if (authNoticeModalEl) {
  authNoticeModalEl.addEventListener('click', (e) => {
    if (e.target === authNoticeModalEl) closeAuthNoticeModal();
  });
}
const authNoticePrimaryBtn = document.getElementById('authNoticePrimaryBtn');
if (authNoticePrimaryBtn) {
  authNoticePrimaryBtn.addEventListener('click', () => {
    const fn = authNoticePrimaryHandler;
    closeAuthNoticeModal();
    if (typeof fn === 'function') fn();
  });
}
const authNoticeSecondaryBtn = document.getElementById('authNoticeSecondaryBtn');
if (authNoticeSecondaryBtn) {
  authNoticeSecondaryBtn.addEventListener('click', () => {
    const fn = authNoticeSecondaryHandler;
    closeAuthNoticeModal();
    if (typeof fn === 'function') fn();
  });
}
const authNoticeSuggestionBtn = document.getElementById('authNoticeSuggestionBtn');
if (authNoticeSuggestionBtn) {
  authNoticeSuggestionBtn.addEventListener('click', () => {
    const fn = authNoticeSuggestionHandler;
    closeAuthNoticeModal();
    if (typeof fn === 'function') fn();
  });
}

function startResendCooldown(seconds = 60) {
  const resendBtn = document.getElementById('resendVerificationBtn');
  if (!resendBtn) return;
  if (resendCooldownTimer) clearInterval(resendCooldownTimer);
  let remaining = seconds;
  resendBtn.disabled = true;
  resendBtn.textContent = `Resend Verification Email (${remaining}s)`;
  resendCooldownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(resendCooldownTimer);
      resendCooldownTimer = null;
      resendBtn.disabled = false;
      resendBtn.textContent = 'Resend Verification Email';
    } else {
      resendBtn.textContent = `Resend Verification Email (${remaining}s)`;
    }
  }, 1000);
}

function showVerifyEmailPanel(email, options = {}) {
  pendingVerificationEmail = String(email || '').trim().toLowerCase();
  const authTabs = document.querySelector('.auth-tabs');
  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const verifyPanel = document.getElementById('verifyEmailPanel');
  const emailDisplay = document.getElementById('verifyEmailAddress');
  const verifyErr = document.getElementById('verifyEmailError');
  const verifyOk = document.getElementById('verifyEmailSuccess');

  if (authTabs) authTabs.style.display = 'none';
  if (loginForm) loginForm.style.display = 'none';
  if (signupForm) signupForm.style.display = 'none';
  if (verifyPanel) verifyPanel.style.display = 'flex';
  if (emailDisplay) emailDisplay.textContent = pendingVerificationEmail;
  if (verifyErr) verifyErr.style.display = 'none';
  if (verifyOk) {
    if (options.successMessage) {
      verifyOk.textContent = options.successMessage;
      verifyOk.style.display = 'block';
    } else {
      verifyOk.style.display = 'none';
    }
  }
  if (options.startCooldown) {
    startResendCooldown(60);
  }
  reloadIcons();
}

function hideVerifyEmailPanel() {
  const authTabs = document.querySelector('.auth-tabs');
  const verifyPanel = document.getElementById('verifyEmailPanel');
  if (authTabs) authTabs.style.display = 'flex';
  if (verifyPanel) verifyPanel.style.display = 'none';
}

// Tab switching
document.getElementById('authTabLogin').addEventListener('click', () => switchAuthTab('login'));
document.getElementById('authTabSignup').addEventListener('click', () => switchAuthTab('signup'));

function switchAuthTab(mode) {
  hideVerifyEmailPanel();
  document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
  document.getElementById(mode === 'login' ? 'authTabLogin' : 'authTabSignup').classList.add('active');
  document.getElementById('loginForm').style.display = mode === 'login' ? 'block' : 'none';
  document.getElementById('signupForm').style.display = mode === 'signup' ? 'block' : 'none';
  document.getElementById('loginError').style.display = 'none';
  document.getElementById('signupError').style.display = 'none';
  const loginResendBtn = document.getElementById('loginResendVerifyBtn');
  if (loginResendBtn) loginResendBtn.style.display = 'none';
}

const backToLoginFromVerifyBtn = document.getElementById('backToLoginFromVerifyBtn');
if (backToLoginFromVerifyBtn) {
  backToLoginFromVerifyBtn.addEventListener('click', () => {
    switchAuthTab('login');
    const loginEmailInput = document.getElementById('loginEmail');
    if (loginEmailInput && pendingVerificationEmail) {
      loginEmailInput.value = pendingVerificationEmail;
    }
  });
}

const resendVerificationBtn = document.getElementById('resendVerificationBtn');
if (resendVerificationBtn) {
  resendVerificationBtn.addEventListener('click', async () => {
    if (!pendingVerificationEmail) return;
    const verifyErr = document.getElementById('verifyEmailError');
    const verifyOk = document.getElementById('verifyEmailSuccess');
    if (verifyErr) verifyErr.style.display = 'none';
    if (verifyOk) verifyOk.style.display = 'none';

    resendVerificationBtn.disabled = true;
    resendVerificationBtn.textContent = 'Sending...';
    const { error } = await arctimeResendVerificationEmail(pendingVerificationEmail);
    if (error) {
      if (verifyErr) {
        verifyErr.textContent = error.message || 'Could not resend verification email right now. Please wait a moment and try again.';
        verifyErr.style.display = 'block';
      }
      resendVerificationBtn.disabled = false;
      resendVerificationBtn.textContent = 'Resend Verification Email';
      return;
    }

    if (verifyOk) {
      verifyOk.textContent = 'Verification email resent! Please check your inbox and Spam/Junk folder.';
      verifyOk.style.display = 'block';
    }
    startResendCooldown(60);
  });
}

const loginResendVerifyBtn = document.getElementById('loginResendVerifyBtn');
if (loginResendVerifyBtn) {
  loginResendVerifyBtn.addEventListener('click', () => {
    const email = pendingVerificationEmail || document.getElementById('loginEmail').value.trim();
    if (email) {
      showVerifyEmailPanel(email);
    }
  });
}

// Login form
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errorEl = document.getElementById('loginError');
  const loginBtn = document.getElementById('loginBtn');
  const resendLinkBtn = document.getElementById('loginResendVerifyBtn');
  errorEl.style.display = 'none';
  if (resendLinkBtn) resendLinkBtn.style.display = 'none';

  loginBtn.disabled = true;
  loginBtn.textContent = 'Signing in...';
  try {
    const { error } = await arctimeSignIn(email, password);
    if (error) {
      if (isEmailNotConfirmedError(error)) {
        pendingVerificationEmail = email.toLowerCase();
        errorEl.textContent = 'Please verify your email address before signing in. Check your inbox for the confirmation link.';
        errorEl.style.display = 'block';
        if (resendLinkBtn) resendLinkBtn.style.display = 'inline-block';
        showCheckEmailPopup(pendingVerificationEmail, { isLoginAttempt: true });
        return;
      }
      errorEl.textContent = error.message;
      errorEl.style.display = 'block';
      return;
    }

    // Successfully authenticated, load app data and transition UI
    await loadAppData();
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = 'Sign In';
  }
});

// Signup form
document.getElementById('signupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const rawEmail = document.getElementById('signupEmail').value.trim();
  const password = document.getElementById('signupPassword').value;
  const displayName = document.getElementById('signupDisplayName').value.trim();
  const username = document.getElementById('signupUsername').value.trim().toLowerCase().replace(/^@+/, '');
  const errorEl = document.getElementById('signupError');
  const signupBtn = document.getElementById('signupBtn');
  errorEl.style.display = 'none';

  // Layer 1: strict email syntax, typo, fake-domain, and disposable-provider check
  const emailCheck = validateSignupEmailFormat(rawEmail);
  if (!emailCheck.valid) {
    errorEl.textContent = emailCheck.reason;
    errorEl.style.display = 'block';
    showInvalidEmailPopup(emailCheck.reason, emailCheck.suggestion || '');
    return;
  }
  const email = emailCheck.email;

  if (!password || password.length < 6) {
    errorEl.textContent = 'Password must be at least 6 characters long.';
    errorEl.style.display = 'block';
    return;
  }

  if (!displayName) {
    errorEl.textContent = 'Display name is required';
    errorEl.style.display = 'block';
    return;
  }

  if (!username) {
    errorEl.textContent = 'Username is required';
    errorEl.style.display = 'block';
    return;
  }

  signupBtn.disabled = true;
  signupBtn.textContent = 'Verifying email...';

  try {
    // Layer 2: live DNS MX check to verify the email domain actually exists & receives mail
    const { data: domainCheck } = await arctimeVerifyEmailDomain(email);
    if (domainCheck && domainCheck.valid === false) {
      const reason = domainCheck.reason || 'That email does not look real. Please type a real email address.';
      errorEl.textContent = reason;
      errorEl.style.display = 'block';
      showInvalidEmailPopup(reason, domainCheck.suggestion || '');
      return;
    }

    signupBtn.textContent = 'Creating account...';

    // Check username availability first so taken usernames show a clear message
    const { data: existingProfile } = await arctimeGetProfileByUsername(username);
    if (existingProfile) {
      errorEl.textContent = 'That username is already taken. Please choose another.';
      errorEl.style.display = 'block';
      return;
    }

    // Layer 3: Supabase Auth signup requires real inbox verification before a session is issued
    const { data, error } = await arctimeSignUp(email, password, displayName, username);

    if (error) {
      errorEl.textContent = error.message;
      errorEl.style.display = 'block';
      return;
    }

    // Supabase returns an empty identities array when the email is already registered
    if (!data?.session && data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      errorEl.textContent = 'An account with this email already exists. Please sign in instead.';
      errorEl.style.display = 'block';
      return;
    }

    // Enter the app immediately only if Supabase returned a verified session
    if (data && data.session) {
      showToast('Account created! Logging you in...', 'success');
      await loadAppData();
      return;
    }

    // Account created pending email verification — show clear pop-up + instructions so user knows to open their email
    showVerifyEmailPanel(email, { startCooldown: true });
    showCheckEmailPopup(email, { isLoginAttempt: false });
  } finally {
    signupBtn.disabled = false;
    signupBtn.textContent = 'Create Account';
  }
});

// Add a sign-out button to the sidebar
function addSignOutButton() {
  const existing = document.getElementById('signOutBtn');
  if (existing) existing.remove();
  
  const profileCard = document.getElementById('userProfileCard');
  const btn = document.createElement('button');
  btn.id = 'signOutBtn';
  btn.className = 'user-menu-btn';
  btn.innerHTML = '<i data-lucide="log-out" style="width: 14px; height: 14px;"></i> Sign Out';
  
  const handleLogout = async () => {
    await arctimeSignOut();
    window.location.reload();
  };
  
  btn.addEventListener('click', handleLogout);
  profileCard.parentNode.insertBefore(btn, profileCard.nextSibling);
  
  let drawerSignOut = document.getElementById('drawerSignOutBtn');
  if (!drawerSignOut) {
    // Fallback: If the HTML is cached and does not have the button in DOM, inject it dynamically!
    const drawerContent = document.querySelector('#settingsDrawerInner .drawer-content') || document.querySelector('#settingsDrawer .drawer-content');
    if (drawerContent) {
      const wrapperDiv = document.createElement('div');
      wrapperDiv.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';
      wrapperDiv.style.marginTop = '16px';
      wrapperDiv.style.paddingTop = '16px';
      
      const injectBtn = document.createElement('button');
      injectBtn.type = 'button';
      injectBtn.className = 'user-menu-btn';
      injectBtn.id = 'drawerSignOutBtn';
      injectBtn.style.width = '100%';
      injectBtn.style.display = 'flex';
      injectBtn.style.alignItems = 'center';
      injectBtn.style.justifyContent = 'center';
      injectBtn.style.gap = '8px';
      injectBtn.style.padding = '12px';
      injectBtn.style.background = 'rgba(239, 68, 68, 0.1)';
      injectBtn.style.border = '1px solid rgba(239, 68, 68, 0.15)';
      injectBtn.style.color = '#ef4444';
      injectBtn.style.borderRadius = '10px';
      injectBtn.style.cursor = 'pointer';
      injectBtn.style.fontSize = '13px';
      injectBtn.style.fontWeight = '600';
      injectBtn.style.transition = 'all 0.2s';
      injectBtn.innerHTML = '<i data-lucide="log-out" style="width: 16px; height: 16px;"></i> Sign Out';
      
      wrapperDiv.appendChild(injectBtn);
      drawerContent.appendChild(wrapperDiv);
      drawerSignOut = injectBtn;
    }
  }
  
  if (drawerSignOut) {
    // Remove old listeners by cloning or just clear and re-add
    const newDrawerSignOut = drawerSignOut.cloneNode(true);
    drawerSignOut.parentNode.replaceChild(newDrawerSignOut, drawerSignOut);
    newDrawerSignOut.addEventListener('click', handleLogout);
  }
  
  reloadIcons();
}

function normalizeAvatarUrl(url) {
  const oldUrl = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80';
  const corruptDefaultPrefix = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAH0AAACACAMAAAARUpbQ';
  if (!url || url === oldUrl || String(url).startsWith(corruptDefaultPrefix)) {
    return DEFAULT_AVATAR_URL;
  }
  return url;
}

// -------------------------------------------------------------
// AUTH-GATED APP LOADER
// -------------------------------------------------------------

async function loadAppData() {
  const { session } = await arctimeGetSession();
  
  if (!session) {
    // Show auth overlay, hide app
    authOverlay.classList.remove('hidden');
    document.getElementById('appContainer').style.display = 'none';
    document.getElementById('loadingScreen').classList.add('hidden');
    return;
  }
  
  state.session = session;
  state.user = session.user;
  state.userId = session.user.id;
  
  // Load profile
  const profileResult = await arctimeGetProfile(session.user.id);
  let profile = profileResult.data;
  const profileError = profileResult.error;
  
  if (profileError) {
    console.error('Failed to load profile from Supabase:', profileError);
    if (profileError.message === 'Failed to fetch' || profileError.status === 0 || profileError.status === '0') {
      showToast('Database connection blocked! Please disable Brave Shields/ad-blockers.', 'info');
    } else {
      showToast('Profile load error: ' + profileError.message, 'info');
    }
  }
  
  if (!profile && !profileError) {
    // Fail-safe: if profile doesn't exist in the database (e.g. registered before trigger activation),
    // we create it now since we are logged in and RLS allows inserting our own profile.
    const meta = session.user.user_metadata || {};
    const fallbackDisplayName = meta.display_name || 'New User';
    const fallbackUsername = meta.username || 'user_' + session.user.id.substring(0, 8);
    
    const { data: createdProfile } = await arctimeCreateProfile({
      id: session.user.id,
      display_name: fallbackDisplayName,
      username: fallbackUsername,
      avatar_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAH0AAACACAMAAAARUpbQAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAABXUExURSQmJywuMDY4OS4wMj9BQkZISV1fYV5hYmttbm9xc21vcXBydGdpak5QUh8hImVnamhqbGxub2xucGlrbFZYWXByc01PUT0/QXFzdHBvcmpsbW1wb////8q1kaEAAAABYktHRBycBEEHAAAAB3RJTUUH6gYLEzQPFr8TqgAAACp0RVh0Q3JlYXRpb24gVGltZQBUaHUgMTEgSnVuIDIwMjYgMjA6NTA6NTkgQlNUdvb+bgAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0wNi0xMVQxOTo1MDo1OSswMDowMHzKYdgAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMDYtMTFUMTk6NTA6NTkrMDA6MDANl9lkAAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTA2LTExVDE5OjUyOjE1KzAwOjAwHZ1MCAAAABl0RVh0U29mdHdhcmUAZ25vbWUtc2NyZWVuc2hvdO8Dvz4AAAUESURBVGje7ZvdcqM6DIADiUESJkZrQ9Ke93/PM0CSZlNbtoPTzuxEF+0V+awfy0Iyu91b3vKWt7zlLW95y1t2VX0v+58D7w+qaVtAJFiEsNNN26u6ei33uKvq3gyEhEjEf+gqTMSI1qn6dfBKuYGREIC+yWwDGpHN9JoF1L1GXCwNAOzlz6tCalRxF9QOEYE81G+rQDRTUX7dEDIkoFfBzvbFtkHtsEsFX6XTZexfTYDAq96YswBz2g4/6e4ST5l0QOo3ql/1iMQ3h2fpjjCawyaPNx1BDvEeviSlfgOcs5T1Rp971vrKbmUTWTTPJT933qz57AC0z+DdmZeHN/M7nY93Z4YydBqztXfnkQrBiTBTe3fGMuALHnLwCmOp5ePj4/r/I0n79FPntD6RQP9IpBO6VPh+Pcdly2epnoGvGoSo7jM40/cqiT7hWkfEoi4Tj5Di+jr+QzwfuczMn/Mf+5lW9HQptm8xhh601uZB9DBYuexjGuO2VzIcwH4jfy0BpOMYEKpjJN61QGfiMPrCD8MJuthp3yMI4WZNTLSgO0Mk5dUgGf4zChe1JxrlwOs74sAjzEMC3BhtpdiTlK9x3k0BeNzsFxG0FzNe34WezIAb/SeMFzxfaQ6uO9HouvJMQpGrRmHDpMPNIJheB2vcJhzwsY2e7vnQC0YtZMoc1Y2xYTWCcaeE95b0mDNyzqHQUSedLxkxJ5seAuf8XjqjstxuTPgtCMgf9QqFYMmkC1HPJpRlf4Luz7bVgOXoUq73Or4S31hzdZfovj13QBBKk2K6A2DroZ+QIdwUKxfzQMaTbHskoSOXBzc2fFyBN+xakmrCTDqwVOJ46K4k3YqdTU/QO5TK8Wy6FPS9l04F6cJv+WrLsnTpt/J1L7bjfoIOv0sXX2un36R7dacfo7tcel5dJ/u9+6fpOjvmW5EOWY6PtNY9p0wjt0yylIdseqxhU8zwfnpk5pZuei1tNyBvZVVHZo3pyoNsxdFHrzTJkhp4OtLmRE+ijQX93CYs4nQ6e1/kJpSfgyTlo/DAS2yNsSmz1Ke8yACxH0H/e1yl47MQkN+ktQWI6M5joHPjEiYxc4s4yB7izxNhoGulUmau80Dazl3qRxksACf0yk2gbVTZhId5ueXCD3JbWOxppmDLrE8Zgt1D/1vlpnJk9QzEGGwXpowl/tJ44V9VZ45anona8EzaRJVf3K6/HEADw9bq0FGzc9SLMhFezTztAZEZsOLHsOAgM1IDLCaKgy/nwHoPPKysCMBOSxmBrvlszMi0njGS6Yeh7xVpyKVWa8NxQMw3PkrwX8FXLjtBPlvsYAyOxQel1wTzexSxgt3nbNdvai/g0OXXQgV9+CNbOED8qaQZlB2uuPCS+vJy7J2ryD2Dzsuusou4CPWH9NAFMcfpn9trPcrDVHqKr4JnOJVcrpV+UhstXvxGFZ+GL7tOH/4vrScJMO3+3q0nhKvvQxy6EsHDJvmh0yDzXZ8NmXDFU5vH7iil8x/PDU/cJTGcWHrID7kr3brr02SfnVJ5XbfMjqLbdKldmU9bSrjxvou7rZgp9iF2yi1lfmSe9rV+Iq/bPBV+Ya+3FXZ/N1wSv0x93B5dGLGP1OTi419+n2FR9v1FPcAFobV/6ziVWqenJa6JwY49RrP9ypVd8Ys7zaaXNbibbGuP5HvhmqqoNSfdO6VZrWTUrtX/ylkCTHjTntN+R/0O+9pKgd92gAAAAASUVORK5CYII=',
      timezone: 'GMT'
    });
    if (createdProfile) {
      profile = createdProfile;
    }
  }

  if (profile) {
    state.username = profile.display_name || '';
    state.usernameHandle = profile.username || '';
    state.avatar = normalizeAvatarUrl(profile.avatar_url || state.avatar);
    state.timezone = profile.timezone || 'GMT';
    state.privacyLevel = profile.privacy_level || 'freebusy';
    if (timezoneSelect) timezoneSelect.value = state.timezone;
  }
  
  // Load Premium subscription & Admin status (must happen before loading periods & group chats)
  const subResult = await arctimeGetMySubscription(session.user.id);
  state.subscription = subResult.data || null;
  state.premiumSchemaMissing = Boolean(subResult.schemaMissing);
  state.isAdmin = Boolean(profile?.is_admin);
  state.isPremium = state.isAdmin || isSubscriptionActive(state.subscription) || isProfilePremium(profile);
  syncSettingsAdminVisibility();

  // Load events (RLS returns own + friends' events) + Premium periods
  const eventsResult = await arctimeGetEvents(0, 6);
  if (eventsResult.error) {
    console.error('Failed to load events from Supabase:', eventsResult.error);
    showToast('Events load error: ' + eventsResult.error.message, 'info');
  }
  const events = eventsResult.data;
  const mappedEvents = events ? events.map(mapDbEventToAppEvent) : [];
  state.events = await attachPeriodsToEvents(mappedEvents);
  
  // Load friendships (get connected friends' profiles)
  const friendsResult = await arctimeGetFriends(session.user.id);
  if (friendsResult.error) {
    console.error('Failed to load friendships from Supabase:', friendsResult.error);
    showToast('Friends load error: ' + friendsResult.error.message, 'info');
  }
  const friends = friendsResult.data;
  state.friendsData = friends || [];
  state.friends = {};
  state.friendsData.forEach(f => {
    state.friends[f.id] = {
      id: f.id,
      name: f.display_name || f.username,
      username: f.username,
      avatar: normalizeAvatarUrl(f.avatar_url),
      color: '#8B5CF6', // Default color; could be stored per-friendship
      status: 'Available',
      statusType: 'free',
      isPremium: isProfilePremium(f),
      premium_until: f.premium_until || null,
      privacyLevel: f.privacy_level || 'freebusy'
    };
  });

  // Load Premium Group Chats (memberships remain visible if expired so Renew Premium lock works)
  const groupChatsResult = await arctimeGetGroupChats();
  state.groupChats = groupChatsResult.data || [];
  
  // Load friend requests and enrich with profile info
  const { data: requests } = await arctimeGetFriendRequests(session.user.id);
  if (requests) {
    const pendingSent = requests.filter(r => r.sender_id === session.user.id && r.status === 'pending');
    const pendingIncoming = requests.filter(r => r.receiver_id === session.user.id && r.status === 'pending');
    
    // Enrich sent requests with receiver profile
    const receiverIds = [...new Set(pendingSent.map(r => r.receiver_id))];
    const senderIds = [...new Set(pendingIncoming.map(r => r.sender_id))];
    const allProfileIds = [...new Set([...receiverIds, ...senderIds])];
    const profiles = {};
    for (const pid of allProfileIds) {
      const { data: p } = await arctimeGetProfile(pid);
      if (p) profiles[pid] = p;
    }
    
    state.sentRequests = pendingSent.map(r => ({
      ...r,
      receiver_username: profiles[r.receiver_id]?.username || 'unknown',
      name: profiles[r.receiver_id]?.display_name || 'Unknown'
    }));
    state.incomingRequests = pendingIncoming.map(r => ({
      ...r,
      sender_username: profiles[r.sender_id]?.username || 'unknown',
      name: profiles[r.sender_id]?.display_name || 'Unknown'
    }));
  }
  
  // Hide auth, show app
  authOverlay.classList.add('hidden');
  document.getElementById('loadingScreen').classList.add('hidden');
  document.getElementById('appContainer').style.display = '';
  
  // Set up real-time subscriptions
  setupRealtime();
  
  // Render everything
  renderUserProfileBadge();
  userProfileAvatar.src = state.avatar;
  addSignOutButton();
  
  renderFriendsSidebar();
  renderActiveAttendeeChips();
  syncQuickBusyStatusUI();
  startLiveClockSync();
  renderCalendarHeader();
  renderTimeLabels();
  renderCalendar();
  updateSmartSuggestions();
  renderSharedEventsWidget();
  loadWallpaper();
  updateBadgeDisplay();
  renderNotificationsList();
  updateNotificationsBadge();
  updateClipboardBanner();
  renderChatFriends();
  renderPremiumView();
  
  if (typeof setupMobileAdaptation === 'function') {
    setupMobileAdaptation();
  }

  // Handle cosmetic Stripe Checkout return query params while verifying status via Supabase
  const returnParams = new URLSearchParams(window.location.search);
  const premiumReturn = returnParams.get('premium');
  if (premiumReturn === 'success' || premiumReturn === 'canceled') {
    returnParams.delete('premium');
    const cleanUrl = `${window.location.pathname}${returnParams.toString() ? '?' + returnParams.toString() : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', cleanUrl);
    openPremiumView();
    if (premiumReturn === 'success') {
      showToast('Payment received! Confirming your ArcTime Premium status...', 'success');
      setTimeout(() => refreshSubscriptionAndPremiumData(), 2500);
    } else {
      showToast('Premium checkout was canceled.', 'info');
    }
    return;
  }
  
  showToast(`Welcome, ${state.username}!`, 'success');
}

function renderUserProfileBadge() {
  userProfileName.textContent = state.username;
  if (isCurrentUserPremium()) {
    const badge = document.createElement('span');
    badge.className = 'premium-crown-badge';
    badge.title = state.isAdmin ? 'ArcTime Admin & Premium' : 'ArcTime Premium Active (£5/mo)';
    badge.innerHTML = '<i data-lucide="crown" style="width: 13px; height: 13px;"></i>';
    userProfileName.appendChild(badge);
  }
  if (state.isAdmin) {
    const adminPill = document.createElement('span');
    adminPill.className = 'admin-pill-badge';
    adminPill.textContent = 'ADMIN';
    userProfileName.appendChild(adminPill);
  }
}

async function refreshSubscriptionAndPremiumData() {
  if (!state.userId) return;
  const [subResult, profileResult] = await Promise.all([
    arctimeGetMySubscription(state.userId),
    arctimeGetProfile(state.userId)
  ]);
  state.subscription = subResult.data || null;
  state.premiumSchemaMissing = Boolean(subResult.schemaMissing);
  if (profileResult?.data) {
    state.isAdmin = Boolean(profileResult.data.is_admin);
  }
  state.isPremium = state.isAdmin || isSubscriptionActive(state.subscription) || isProfilePremium(profileResult?.data);
  syncSettingsAdminVisibility();

  const friendsResult = await arctimeGetFriends(state.userId);
  if (!friendsResult.error && friendsResult.data) {
    state.friendsData = friendsResult.data;
    state.friendsData.forEach(f => {
      if (state.friends[f.id]) {
        state.friends[f.id].isPremium = isProfilePremium(f);
        state.friends[f.id].premium_until = f.premium_until || null;
        state.friends[f.id].privacyLevel = f.privacy_level || 'freebusy';
      }
    });
  }

  const groupChatsResult = await arctimeGetGroupChats();
  if (!groupChatsResult.error) {
    state.groupChats = groupChatsResult.data || [];
  }

  await refreshEventsFromSupabase(true);
  renderUserProfileBadge();
  renderFriendsSidebar();
  renderPremiumView();
  renderChatFriends();
  if (state.activeChatType === 'group' && state.activeChatGroupId) {
    await selectGroupChat(state.activeChatGroupId);
  }
  reloadIcons();
}

let lastEventsRefreshAt = 0;
let syncLifecycleListenersBound = false;

async function refreshEventsFromSupabase(force = false) {
  if (!state.userId) return;
  const now = Date.now();
  if (!force && now - lastEventsRefreshAt < 1500) return;
  lastEventsRefreshAt = now;

  const { data, error } = await arctimeGetEvents(0, 6);
  if (error || !data) return;

  const localOnly = state.events.filter(e => e.id && e.id.endsWith('-sim-busy'));
  const hydrated = await attachPeriodsToEvents(data.map(mapDbEventToAppEvent));
  state.events = [...hydrated, ...localOnly];
  syncQuickBusyStatusUI();
  renderCalendar();
  updateSmartSuggestions();
  renderSharedEventsWidget();
}

function setupRealtime() {
  // Unsubscribe existing
  if (state._eventsChannel) arctimeUnsubscribe(state._eventsChannel);
  if (state._requestsChannel) arctimeUnsubscribe(state._requestsChannel);
  if (state._messagesChannel) arctimeUnsubscribe(state._messagesChannel);
  if (state._groupMessagesChannel) arctimeUnsubscribe(state._groupMessagesChannel);
  if (state._subscriptionChannel) arctimeUnsubscribe(state._subscriptionChannel);
  
  // Subscribe to events changes
  state._eventsChannel = arctimeSubscribeEvents('events', async () => {
    await refreshEventsFromSupabase(true);
  });

  // Mobile browsers suspend WebSockets when backgrounded; re-fetch when returning to the app
  if (!syncLifecycleListenersBound) {
    syncLifecycleListenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        refreshEventsFromSupabase();
      }
    });
    window.addEventListener('focus', () => {
      refreshEventsFromSupabase();
    });
    window.addEventListener('online', () => {
      refreshEventsFromSupabase(true);
    });
  }
  
  // Subscribe to new friend requests
  if (state.userId) {
    state._requestsChannel = arctimeSubscribeFriendRequests(state.userId, async (payload) => {
      const req = payload.new;
      if (req && req.status === 'pending') {
        const { data: profile } = await arctimeGetProfile(req.sender_id);
        const enriched = {
          ...req,
          sender_username: profile?.username || 'unknown',
          name: profile?.display_name || 'Someone'
        };
        state.incomingRequests.push(enriched);
        renderFriendsHub();
        updateBadgeDisplay();
        addNotification('Friend Request', `Friend request from ${enriched.name}!`, 'info');
      }
    });
    state._messagesChannel = arctimeSubscribeMessages(handleRealtimeChatMessage);
    state._groupMessagesChannel = arctimeSubscribeGroupMessages(handleRealtimeGroupMessage, (payload) => {
      if (payload?.eventType === 'DELETE' && payload.old?.id) {
        const deletedId = payload.old.id;
        state.groupChats = (state.groupChats || []).filter(g => g.id !== deletedId);
        delete state.groupChatPreviews[deletedId];
        if (state.activeChatType === 'group' && state.activeChatGroupId === deletedId) {
          closeChatConversation();
          showToast('This group chat was deleted.', 'info');
        } else {
          renderChatGroups();
        }
      } else {
        loadChatPreviews();
      }
    });
    state._subscriptionChannel = arctimeSubscribeSubscription(state.userId, () => {
      refreshSubscriptionAndPremiumData();
    });
  }
}

// -------------------------------------------------------------
// SUPABASE-BACKED PERSISTENCE (replaces localStorage)
// -------------------------------------------------------------

async function saveEventsToStorage() {
  // Preserve local-only events (busy status, sim slots) before re-fetch
  const localOnly = state.events.filter(
    e => e.id === 'u-busy-temp' || e.id.endsWith('-sim-busy')
  );
  const { data } = await arctimeGetEvents(0, 6);
  if (data) {
    const hydrated = await attachPeriodsToEvents(data.map(mapDbEventToAppEvent));
    state.events = [...hydrated, ...localOnly];
  }
}

function saveRequestsToStorage() {
  // Requests are managed through Supabase directly.
  // Local state arrays are updated by the handlers.
}

// -------------------------------------------------------------
// 8. SYSTEM INITIALIZATION
// -------------------------------------------------------------
let authStateListenerRegistered = false;

function init() {
  document.getElementById('loadingScreen').classList.remove('hidden');
  authOverlay.classList.add('hidden');

  const rawHash = window.location.hash || '';
  const hashParams = new URLSearchParams(rawHash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  const authErrorDesc = hashParams.get('error_description') || searchParams.get('error_description');
  const isVerificationReturn =
    hashParams.get('type') === 'signup' ||
    hashParams.has('access_token') ||
    searchParams.has('code');

  if (authErrorDesc) {
    const loginErrorEl = document.getElementById('loginError');
    if (loginErrorEl) {
      loginErrorEl.textContent = authErrorDesc.replace(/\+/g, ' ');
      loginErrorEl.style.display = 'block';
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (!authStateListenerRegistered && typeof arctimeOnAuth === 'function') {
    authStateListenerRegistered = true;
    arctimeOnAuth((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session) {
        if (window.location.hash.includes('access_token=') || window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        hideVerifyEmailPanel();
        if (!state.userId) {
          loadAppData().then(() => {
            if (isVerificationReturn) {
              showToast('Email verified! Welcome to ArcTime.', 'success');
            }
          });
        }
      }
    });
  }

  loadAppData();
}

// Kick off

// -------------------------------------------------------------
// Wallpaper Customization Mechanics
// -------------------------------------------------------------
function loadWallpaper() {
  const savedWallpaper = localStorage.getItem('arctime_wallpaper');
  const savedOpacity = localStorage.getItem('arctime_wallpaper_opacity');
  const savedBlur = localStorage.getItem('arctime_wallpaper_blur');
  
  if (savedWallpaper) {
    wallpaperBgLayer.style.backgroundImage = `url(${savedWallpaper})`;
    wallpaperAdjusters.style.display = 'flex';
    resetWallpaperBtn.style.display = 'flex';
    
    // Opacity loading
    if (savedOpacity !== null) {
      wallpaperBgLayer.style.opacity = savedOpacity / 100;
      wallpaperOpacityInput.value = savedOpacity;
    } else {
      wallpaperBgLayer.style.opacity = 0.3;
      wallpaperOpacityInput.value = 30;
    }
    
    // Blur loading
    if (savedBlur !== null) {
      wallpaperBgLayer.style.filter = `blur(${savedBlur}px)`;
      wallpaperBlurInput.value = savedBlur;
    } else {
      wallpaperBgLayer.style.filter = 'blur(0px)';
      wallpaperBlurInput.value = 0;
    }
  } else {
    wallpaperBgLayer.style.backgroundImage = 'none';
    wallpaperAdjusters.style.display = 'none';
    resetWallpaperBtn.style.display = 'none';
  }
}

// Upload Trigger Button
uploadWallpaperBtn.addEventListener('click', () => {
  wallpaperInput.click();
});

// File reader listener
wallpaperInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  // File size limit (approx 3MB) to prevent localStorage quota issues
  if (file.size > 3 * 1024 * 1024) {
    showToast('Image is too large! Please choose an image smaller than 3MB.', 'info');
    return;
  }
  
  const reader = new FileReader();
  reader.onload = function(event) {
    const dataUrl = event.target.result;
    
    try {
      localStorage.setItem('arctime_wallpaper', dataUrl);
      // Default adjustments on upload
      localStorage.setItem('arctime_wallpaper_opacity', '30');
      localStorage.setItem('arctime_wallpaper_blur', '0');
      
      loadWallpaper();
      addNotification('Wallpaper Updated', 'Custom chat wallpaper set successfully!', 'success');
    } catch(err) {
      showToast('Failed to save wallpaper: LocalStorage quota exceeded. Choose a smaller image!', 'info');
      console.error(err);
    }
  };
  
  reader.readAsDataURL(file);
});

// Opacity adjust slider
wallpaperOpacityInput.addEventListener('input', (e) => {
  const val = e.target.value;
  wallpaperBgLayer.style.opacity = val / 100;
  localStorage.setItem('arctime_wallpaper_opacity', val);
});

// Blur adjust slider
wallpaperBlurInput.addEventListener('input', (e) => {
  const val = e.target.value;
  wallpaperBgLayer.style.filter = `blur(${val}px)`;
  localStorage.setItem('arctime_wallpaper_blur', val);
});

// Reset Wallpaper button click
resetWallpaperBtn.addEventListener('click', () => {
  localStorage.removeItem('arctime_wallpaper');
  localStorage.removeItem('arctime_wallpaper_opacity');
  localStorage.removeItem('arctime_wallpaper_blur');
  
  loadWallpaper();
  addNotification('Wallpaper Reset', 'Wallpaper cleared and reset to default', 'info');
});

// -------------------------------------------------------------
// User Settings Drawer Mechanics
// -------------------------------------------------------------

// -------------------------------------------------------------
// ADMIN ACCOUNTS MANAGEMENT (DEDICATED SETTINGS AREA)
// -------------------------------------------------------------
let activeSettingsTab = 'general';
let adminManagedUsers = [];
let adminUsersFilter = 'all';

function syncSettingsAdminVisibility() {
  const adminTabs = document.getElementById('settingsAdminTabs');
  if (adminTabs) {
    adminTabs.style.display = state.isAdmin ? 'flex' : 'none';
  }
  if (!state.isAdmin && activeSettingsTab === 'admin') {
    switchSettingsTab('general');
  }
}

function switchSettingsTab(tab) {
  if (tab === 'admin' && !state.isAdmin) {
    tab = 'general';
  }
  activeSettingsTab = tab;

  const generalBtn = document.getElementById('settingsTabGeneralBtn');
  const adminBtn = document.getElementById('settingsTabAdminBtn');
  const generalSection = document.getElementById('settingsGeneralSection');
  const adminSection = document.getElementById('settingsAdminSection');

  if (generalBtn) generalBtn.classList.toggle('active', tab === 'general');
  if (adminBtn) adminBtn.classList.toggle('active', tab === 'admin');
  if (generalSection) generalSection.style.display = tab === 'general' ? 'flex' : 'none';
  if (adminSection) adminSection.style.display = tab === 'admin' ? 'flex' : 'none';
  if (settingsDrawer) settingsDrawer.classList.toggle('admin-mode', tab === 'admin');

  reloadIcons();

  if (tab === 'admin') {
    loadAdminUsers();
  }
}

function updateAdminStatsUI(accounts) {
  const totalEl = document.getElementById('adminStatTotal');
  const verifiedEl = document.getElementById('adminStatVerified');
  const unverifiedEl = document.getElementById('adminStatUnverified');
  const premiumEl = document.getElementById('adminStatPremium');

  const total = accounts.length;
  const verified = accounts.filter(a => a.email_confirmed).length;
  const unverified = total - verified;
  const premium = accounts.filter(a => a.is_premium).length;

  if (totalEl) totalEl.textContent = String(total);
  if (verifiedEl) verifiedEl.textContent = String(verified);
  if (unverifiedEl) unverifiedEl.textContent = String(unverified);
  if (premiumEl) premiumEl.textContent = String(premium);
}

function renderAdminUsers() {
  const listEl = document.getElementById('adminUsersList');
  if (!listEl) return;

  const query = String(document.getElementById('adminUserSearchInput')?.value || '').trim().toLowerCase().replace(/^@+/, '');

  const filtered = adminManagedUsers.filter(acc => {
    if (adminUsersFilter === 'unverified' && acc.email_confirmed) return false;
    if (adminUsersFilter === 'premium' && !acc.is_premium) return false;
    if (!query) return true;
    return (
      String(acc.username || '').toLowerCase().includes(query) ||
      String(acc.display_name || '').toLowerCase().includes(query) ||
      String(acc.email || '').toLowerCase().includes(query)
    );
  });

  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'admin-users-empty';
    empty.textContent = query ? `No accounts matching "${query}".` : 'No accounts in this filter.';
    listEl.appendChild(empty);
    return;
  }

  filtered.forEach(acc => {
    const card = document.createElement('div');
    card.className = 'admin-user-card';

    const top = document.createElement('div');
    top.className = 'admin-user-card-top';

    const identity = document.createElement('div');
    identity.className = 'admin-user-identity';

    const nameRow = document.createElement('div');
    nameRow.className = 'admin-user-name-row';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'admin-user-name';
    nameSpan.textContent = acc.display_name || 'Unnamed User';
    nameRow.appendChild(nameSpan);

    if (acc.username) {
      const handleSpan = document.createElement('span');
      handleSpan.className = 'admin-user-handle';
      handleSpan.textContent = `@${acc.username}`;
      nameRow.appendChild(handleSpan);
    }

    const emailDiv = document.createElement('div');
    emailDiv.className = 'admin-user-email';
    emailDiv.textContent = acc.email || 'No email';

    const metaDiv = document.createElement('div');
    metaDiv.className = 'admin-user-meta';
    const joinedStr = acc.created_at
      ? new Date(acc.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : 'Unknown date';
    metaDiv.textContent = `Joined ${joinedStr}`;

    identity.append(nameRow, emailDiv, metaDiv);

    const badges = document.createElement('div');
    badges.className = 'admin-user-badges';

    if (acc.is_admin) {
      const b = document.createElement('span');
      b.className = 'admin-mini-badge is-admin';
      b.textContent = 'ADMIN';
      badges.appendChild(b);
    }
    if (acc.is_premium) {
      const b = document.createElement('span');
      b.className = 'admin-mini-badge is-premium';
      b.textContent = acc.subscription_provider === 'stripe' ? 'PAID PREMIUM' : 'PREMIUM';
      badges.appendChild(b);
    }
    const verBadge = document.createElement('span');
    verBadge.className = `admin-mini-badge ${acc.email_confirmed ? 'is-verified' : 'is-unverified'}`;
    verBadge.textContent = acc.email_confirmed ? 'Verified' : 'Unverified';
    badges.appendChild(verBadge);

    top.append(identity, badges);
    card.appendChild(top);

    const actions = document.createElement('div');
    actions.className = 'admin-user-actions';

    if (acc.is_admin || acc.id === state.userId) {
      const note = document.createElement('span');
      note.className = 'admin-protected-note';
      note.innerHTML = '<i data-lucide="shield-check"></i> Protected Admin Account';
      actions.appendChild(note);
    } else {
      if (!acc.email_confirmed) {
        const verifyBtn = document.createElement('button');
        verifyBtn.type = 'button';
        verifyBtn.className = 'admin-action-btn is-verify';
        verifyBtn.innerHTML = '<i data-lucide="check-circle-2"></i> Verify Email';
        verifyBtn.addEventListener('click', async () => {
          verifyBtn.disabled = true;
          verifyBtn.textContent = 'Verifying...';
          const { error } = await arctimeAdminConfirmUserEmail(acc.id);
          if (error) {
            showToast(error.message, 'info');
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = '<i data-lucide="check-circle-2"></i> Verify Email';
            reloadIcons();
            return;
          }
          showToast(`Verified email for @${acc.username || acc.email}`, 'success');
          await loadAdminUsers();
        });
        actions.appendChild(verifyBtn);
      }

      if (acc.subscription_provider !== 'stripe') {
        const premBtn = document.createElement('button');
        premBtn.type = 'button';
        premBtn.className = 'admin-action-btn is-premium';
        const willEnable = !acc.is_premium;
        premBtn.innerHTML = willEnable
          ? '<i data-lucide="crown"></i> Grant Premium'
          : '<i data-lucide="crown"></i> Revoke Premium';
        premBtn.addEventListener('click', async () => {
          premBtn.disabled = true;
          premBtn.textContent = willEnable ? 'Granting...' : 'Revoking...';
          const { error } = await arctimeAdminToggleUserPremium(acc.id, willEnable);
          if (error) {
            showToast(error.message, 'info');
            premBtn.disabled = false;
            await loadAdminUsers();
            return;
          }
          showToast(
            willEnable
              ? `Granted complimentary Premium to @${acc.username || acc.email}`
              : `Revoked complimentary Premium from @${acc.username || acc.email}`,
            'success'
          );
          await loadAdminUsers();
          if (typeof renderPremiumView === 'function') renderPremiumView();
        });
        actions.appendChild(premBtn);
      }

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'admin-action-btn is-delete';
      deleteBtn.innerHTML = '<i data-lucide="trash-2"></i> Delete';
      deleteBtn.addEventListener('click', async () => {
        const label = acc.username ? `@${acc.username} (${acc.email})` : acc.email;
        const ok = window.confirm(
          `Permanently delete ${acc.display_name} — ${label}?\n\nThis removes their account, events, messages, and friendships and cannot be undone.`
        );
        if (!ok) return;

        deleteBtn.disabled = true;
        deleteBtn.textContent = 'Deleting...';
        const { error } = await arctimeAdminDeleteUser(acc.id);
        if (error) {
          showToast(error.message, 'info');
          deleteBtn.disabled = false;
          deleteBtn.innerHTML = '<i data-lucide="trash-2"></i> Delete';
          reloadIcons();
          return;
        }
        showToast(`Deleted account ${label}`, 'success');
        await loadAdminUsers();
        if (typeof renderPremiumView === 'function') renderPremiumView();
      });
      actions.appendChild(deleteBtn);
    }

    card.appendChild(actions);
    listEl.appendChild(card);
  });

  reloadIcons();
}

async function loadAdminUsers() {
  if (!state.isAdmin) return;
  const listEl = document.getElementById('adminUsersList');
  const errEl = document.getElementById('adminUsersError');
  if (errEl) errEl.style.display = 'none';
  if (listEl && adminManagedUsers.length === 0) {
    listEl.innerHTML = '<div class="admin-users-empty">Loading accounts...</div>';
  }

  const { data, error } = await arctimeAdminListUsers();
  if (error) {
    if (errEl) {
      errEl.textContent = error.message || 'Could not load accounts.';
      errEl.style.display = 'block';
    }
    if (listEl) {
      listEl.innerHTML = '<div class="admin-users-empty">Failed to load accounts. Click Refresh to try again.</div>';
    }
    return;
  }

  adminManagedUsers = Array.isArray(data?.accounts) ? data.accounts : [];
  updateAdminStatsUI(adminManagedUsers);
  renderAdminUsers();
}

document.getElementById('settingsTabGeneralBtn')?.addEventListener('click', () => switchSettingsTab('general'));
document.getElementById('settingsTabAdminBtn')?.addEventListener('click', () => switchSettingsTab('admin'));
document.getElementById('adminRefreshUsersBtn')?.addEventListener('click', () => loadAdminUsers());
document.getElementById('adminUserSearchInput')?.addEventListener('input', () => renderAdminUsers());
document.querySelectorAll('#adminFilterPills .admin-filter-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('#adminFilterPills .admin-filter-pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    adminUsersFilter = pill.dataset.adminFilter || 'all';
    renderAdminUsers();
  });
});

// Open Settings Drawer
function openSettings() {
  settingsUsername.value = state.username;
  settingsUserUsername.value = state.usernameHandle;
  settingsPrivacy.value = state.privacyLevel;
  settingsAvatarPreview.src = state.avatar;
  
  const settingsEmail = document.getElementById('settingsEmail');
  if (settingsEmail && state.user) {
    settingsEmail.value = state.user.email || '';
  }
  
  settingsUsernameWarning.style.display = 'none';
  syncSettingsAdminVisibility();
  if (state.isAdmin && activeSettingsTab === 'admin') {
    loadAdminUsers();
  }
  reloadIcons();
  
  if (!document.body.classList.contains('is-mobile')) {
    settingsDrawer.classList.add('open');
    settingsDrawerBackdrop.classList.add('open');
  }
}

// Close Settings Drawer
function closeSettings() {
  settingsDrawer.classList.remove('open');
  settingsDrawerBackdrop.classList.remove('open');
  
  if (document.body.classList.contains('is-mobile')) {
    const calendarBtn = document.getElementById('mobileTabCalendar');
    if (calendarBtn) {
      calendarBtn.click();
    }
  }
}

openSettingsBtn.addEventListener('click', openSettings);
userProfileCard.addEventListener('click', openSettings);

closeSettingsBtn.addEventListener('click', closeSettings);
cancelSettingsBtn.addEventListener('click', closeSettings);
settingsDrawerBackdrop.addEventListener('click', closeSettings);

// Trigger Avatar Input
triggerAvatarUploadBtn.addEventListener('click', () => {
  avatarInput.click();
});

// File reader listener for Avatar Photo and WhatsApp-style Cropping Modal
const cropModal = document.getElementById('cropModal');
const closeCropModalBtn = document.getElementById('closeCropModalBtn');
const cancelCropBtn = document.getElementById('cancelCropBtn');
const applyCropBtn = document.getElementById('applyCropBtn');
const cropSourceImage = document.getElementById('cropSourceImage');
const cropZoomSlider = document.getElementById('cropZoomSlider');
const cropWorkspace = document.getElementById('cropWorkspace');

let cropOffsetX = 0;
let cropOffsetY = 0;
let isCropDragging = false;
let cropStartX = 0;
let cropStartY = 0;

function openCropModal(imageSrc) {
  cropSourceImage.src = imageSrc;
  cropModal.classList.add('open');
}

function closeCropModal() {
  cropModal.classList.remove('open');
  avatarInput.value = ''; // Reset input
}

if (closeCropModalBtn) closeCropModalBtn.addEventListener('click', closeCropModal);
if (cancelCropBtn) cancelCropBtn.addEventListener('click', closeCropModal);

// Crop Image loader adjustments
cropSourceImage.onload = function() {
  const aspect = cropSourceImage.naturalWidth / cropSourceImage.naturalHeight;
  const cropSize = 200;
  const workspaceSize = 260;
  let w, h;
  
  if (aspect > 1) {
    // Landscape
    h = cropSize;
    w = cropSize * aspect;
  } else {
    // Portrait or square
    w = cropSize;
    h = cropSize / aspect;
  }
  
  cropSourceImage.style.width = w + 'px';
  cropSourceImage.style.height = h + 'px';
  
  // Center image inside workspace
  cropOffsetX = (workspaceSize - w) / 2;
  cropOffsetY = (workspaceSize - h) / 2;
  cropSourceImage.style.left = cropOffsetX + 'px';
  cropSourceImage.style.top = cropOffsetY + 'px';
  
  // Reset Zoom
  cropZoomSlider.value = 100;
  cropSourceImage.style.transform = 'scale(1)';
};

// Dragging handlers
cropWorkspace.addEventListener('mousedown', (e) => {
  isCropDragging = true;
  cropStartX = e.clientX - cropOffsetX;
  cropStartY = e.clientY - cropOffsetY;
  e.preventDefault();
});

window.addEventListener('mousemove', (e) => {
  if (!isCropDragging) return;
  cropOffsetX = e.clientX - cropStartX;
  cropOffsetY = e.clientY - cropStartY;
  cropSourceImage.style.left = cropOffsetX + 'px';
  cropSourceImage.style.top = cropOffsetY + 'px';
});

window.addEventListener('mouseup', () => {
  isCropDragging = false;
});

// Touch Dragging handlers
cropWorkspace.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    isCropDragging = true;
    cropStartX = e.touches[0].clientX - cropOffsetX;
    cropStartY = e.touches[0].clientY - cropOffsetY;
  }
});

window.addEventListener('touchmove', (e) => {
  if (!isCropDragging || e.touches.length !== 1) return;
  cropOffsetX = e.touches[0].clientX - cropStartX;
  cropOffsetY = e.touches[0].clientY - cropStartY;
  cropSourceImage.style.left = cropOffsetX + 'px';
  cropSourceImage.style.top = cropOffsetY + 'px';
});

window.addEventListener('touchend', () => {
  isCropDragging = false;
});

// Zoom slider changes
cropZoomSlider.addEventListener('input', () => {
  const scale = cropZoomSlider.value / 100;
  cropSourceImage.style.transform = `scale(${scale})`;
});

// Apply Crop handler
applyCropBtn.addEventListener('click', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');
  
  const scale = parseFloat(cropZoomSlider.value) / 100;
  const w = parseFloat(cropSourceImage.style.width);
  const h = parseFloat(cropSourceImage.style.height);
  
  const dw = w * scale;
  const dh = h * scale;
  
  // Calculate top-left scaled coordinate relative to workspace top-left, then offset crop window (30px border)
  const dx = cropOffsetX + (w - dw) / 2 - 30;
  const dy = cropOffsetY + (h - dh) / 2 - 30;
  
  ctx.drawImage(cropSourceImage, dx, dy, dw, dh);
  
  const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
  settingsAvatarPreview.src = croppedDataUrl;
  
  closeCropModal();
  showToast('Profile photo cropped successfully. Save changes to apply.');
});

// File reader listener for Avatar Photo trigger
avatarInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  if (file.size > 1.5 * 1024 * 1024) {
    showToast('Photo is too large! Choose an image smaller than 1.5MB.', 'info');
    return;
  }
  
  const reader = new FileReader();
  reader.onload = function(event) {
    const dataUrl = event.target.result;
    openCropModal(dataUrl);
  };
  reader.readAsDataURL(file);
});

// Save Settings Form
saveSettingsBtn.addEventListener('click', async () => {
  const newUsername = settingsUsername.value.trim();
  if (!newUsername) {
    showToast('Display Name cannot be empty!', 'info');
    return;
  }
  
  const newHandle = settingsUserUsername.value.trim().toLowerCase().replace(/^@/, '');
  if (!newHandle) {
    showToast('Username Handle cannot be empty!', 'info');
    return;
  }
  
  // Validate unique handle: check if it overlaps with any friend's username
  let isDuplicate = false;
  Object.values(state.friends).forEach(friend => {
    if (friend.username === newHandle) {
      isDuplicate = true;
    }
  });
  
  if (isDuplicate) {
    settingsUsernameWarning.style.display = 'flex';
    showToast('Error: Username handle already taken by a friend!', 'info');
    return;
  }
  
  settingsUsernameWarning.style.display = 'none';
  
  // Save to Supabase first before updating local state
  const { error } = await arctimeUpdateProfile(state.userId, {
    display_name: newUsername,
    username: newHandle,
    privacy_level: settingsPrivacy.value,
    avatar_url: settingsAvatarPreview.src
  });
  
  if (error) {
    console.error('Failed to update profile in Supabase:', error);
    showToast('Failed to save settings: ' + error.message, 'info');
    return;
  }
  
  // Update local state only on database success
  state.username = newUsername;
  state.usernameHandle = newHandle;
  state.privacyLevel = settingsPrivacy.value;
  state.avatar = settingsAvatarPreview.src;
  
  // Update UI Card
  userProfileName.textContent = state.username;
  userProfileAvatar.src = state.avatar;
  
  closeSettings();
  addNotification('Settings Saved', 'Profile settings updated successfully!', 'success');
  
  // Re-run renders to reflect changed access level and username
  renderCalendar();
  updateSmartSuggestions();
  
  // If Friends Hub is active, rebuild it
  if (friendsHubWrapper.style.display === 'flex') {
    renderFriendsHub();
  }
});

// -------------------------------------------------------------
// Friends Hub Tab Navigation & Management Mechanics
// -------------------------------------------------------------

// Toggle Views: Calendar vs Friends Hub vs Chats vs Premium
function toggleViewMode(mode) {
  const appContainer = document.querySelector('.app-container');

  const isCalendar = mode === 'calendar';
  const isFriends = mode === 'friends-hub';
  const isChats = mode === 'chats';
  const isPremium = mode === 'premium';
  if (mobilePresenter) {
    mobilePresenter.state.switchTab(
      isCalendar ? 'calendar' : isFriends ? 'friends' : isChats ? 'chats' : 'premium'
    );
  }
  const activeButton = isCalendar
    ? showCalendarBtn
    : isFriends
      ? showFriendsHubBtn
      : isChats
        ? showChatsBtn
        : showPremiumBtn;
  const viewButtons = [showCalendarBtn, showFriendsHubBtn, showChatsBtn, showPremiumBtn].filter(Boolean);

  viewButtons.forEach((button) => {
    const active = button === activeButton;
    button.classList.toggle('active', active);
    button.style.background = active ? 'rgba(255, 255, 255, 0.08)' : 'none';
    if (button === showPremiumBtn) {
      button.style.color = '#fbbf24';
    } else {
      button.style.color = active ? 'var(--text-primary)' : 'var(--text-secondary)';
    }
  });

  calendarWrapper.style.display = isCalendar ? 'flex' : 'none';
  friendsHubWrapper.style.display = isFriends ? 'flex' : 'none';
  chatsWrapper.style.display = isChats ? 'flex' : 'none';
  if (premiumWrapper) premiumWrapper.style.display = isPremium ? 'flex' : 'none';
  appContainer.classList.toggle('friends-mode', isFriends);
  appContainer.classList.toggle('chat-mode', isChats);
  appContainer.classList.toggle('premium-mode', isPremium);

  if (isCalendar) {
    renderCalendar();
    updateSmartSuggestions();
  } else if (isFriends) {
    renderFriendsHub();
  } else if (isChats) {
    renderChatFriends();
    loadChatPreviews();
  } else if (isPremium) {
    renderPremiumView();
  }
}

function openPremiumView() {
  toggleViewMode('premium');
  if (mobilePresenter && document.body.classList.contains('is-mobile')) {
    mobilePresenter.switchTab('premium');
    document.querySelectorAll('.mobile-nav-bar .mobile-nav-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === 'premium');
    });
    updateMobileFabVisibility();
  }
}

showCalendarBtn.addEventListener('click', () => toggleViewMode('calendar'));
showFriendsHubBtn.addEventListener('click', () => toggleViewMode('friends-hub'));
showChatsBtn.addEventListener('click', () => toggleViewMode('chats'));
if (showPremiumBtn) showPremiumBtn.addEventListener('click', () => toggleViewMode('premium'));
document.getElementById('openFriendsFromChatsBtn').addEventListener('click', openFriendsFromChats);
chatFriendsList.addEventListener('click', (event) => {
  const friendButton = event.target.closest('[data-friend-id]');
  if (friendButton) selectChatFriend(friendButton.dataset.friendId);
});
if (chatGroupsList) {
  chatGroupsList.addEventListener('click', (event) => {
    const groupButton = event.target.closest('[data-group-id]');
    if (groupButton) selectGroupChat(groupButton.dataset.groupId);
  });
}
chatMessageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const content = chatMessageInput.value.trim();
  if (!content) return;

  if (state.activeChatType === 'group') {
    const groupId = state.activeChatGroupId;
    if (!groupId) return;
    if (!isCurrentUserPremium()) {
      showToast('Renew ArcTime Premium (£5/mo) to send messages in group chats.', 'info');
      openPremiumView();
      return;
    }

    sendChatMessageBtn.disabled = true;
    chatMessageInput.disabled = true;
    try {
      const { data, error } = await arctimeSendGroupMessage(groupId, state.userId, content);
      if (error) {
        console.error('Failed to send group message:', error);
        showToast('Failed to send group message: ' + error.message, 'info');
        return;
      }
      handleRealtimeGroupMessage({ new: data });
      if (state.activeChatGroupId === groupId) chatMessageInput.value = '';
    } finally {
      sendChatMessageBtn.disabled = false;
      chatMessageInput.disabled = false;
      chatMessageInput.focus();
    }
    return;
  }

  const friendId = state.activeChatFriendId;
  if (!friendId) return;

  sendChatMessageBtn.disabled = true;
  chatMessageInput.disabled = true;
  try {
    const { data, error } = await arctimeSendMessage(state.userId, friendId, content);
    if (error) {
      console.error('Failed to send chat message:', error);
      showToast('Failed to send message: ' + error.message, 'info');
      return;
    }

    handleRealtimeChatMessage({ new: data });
    if (state.activeChatFriendId === friendId) chatMessageInput.value = '';
  } catch (sendError) {
    console.error('Failed to send chat message:', sendError);
    showToast('Failed to send message: ' + sendError.message, 'info');
  } finally {
    sendChatMessageBtn.disabled = false;
    chatMessageInput.disabled = false;
    chatMessageInput.focus();
  }
});
chatMessageInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    chatMessageForm.requestSubmit();
  }
});
let isLoadingOlderMessages = false;
async function loadOlderChatMessages() {
  if (!state.chatHasMoreMessages || isLoadingOlderMessages) return;
  if (state.activeChatType === 'group' && !state.activeChatGroupId) return;
  if (state.activeChatType !== 'group' && !state.activeChatFriendId) return;

  isLoadingOlderMessages = true;
  loadOlderMessagesBtn.disabled = true;
  try {
    if (state.activeChatType === 'group') {
      await loadGroupChatMessages(state.activeChatGroupId, false);
    } else {
      await loadChatMessages(state.activeChatFriendId, false);
    }
  } finally {
    isLoadingOlderMessages = false;
    loadOlderMessagesBtn.disabled = false;
  }
}

loadOlderMessagesBtn.addEventListener('click', loadOlderChatMessages);
chatMessagesList.addEventListener('scroll', () => {
  if (chatMessagesList.scrollTop <= 40 && state.chatHasMoreMessages && !isLoadingOlderMessages) {
    loadOlderChatMessages();
  }
}, { passive: true });
chatBackBtn.addEventListener('click', closeChatConversation);

function openFriendsFromChats() {
  toggleViewMode('friends-hub');
  if (mobilePresenter && document.body.classList.contains('is-mobile')) {
    mobilePresenter.switchTab('friends');
    document.querySelectorAll('.mobile-nav-bar .mobile-nav-btn').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === 'friends');
    });
    updateMobileFabVisibility();
  }
}

function renderChatGroups() {
  if (!chatGroupsList) return;
  chatGroupsList.replaceChildren();

  const groups = [...(state.groupChats || [])];
  const isPremium = isCurrentUserPremium();

  if (groups.length === 0) {
    if (!isPremium) {
      const upsell = document.createElement('div');
      upsell.className = 'chat-groups-upsell';
      const text = document.createElement('span');
      text.textContent = 'Create group chats with other ArcTime Premium friends (£5/month).';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'periods-upgrade-link';
      btn.style.alignSelf = 'flex-start';
      btn.textContent = 'Explore Premium';
      btn.addEventListener('click', openPremiumView);
      upsell.append(text, btn);
      chatGroupsList.appendChild(upsell);
    } else {
      const empty = document.createElement('p');
      empty.className = 'chat-friends-empty';
      empty.style.padding = '8px 14px';
      empty.textContent = 'No group chats yet. Click "New Group" to start one with Premium friends.';
      chatGroupsList.appendChild(empty);
    }
    return;
  }

  groups.sort((a, b) => {
    const timeA = Date.parse(state.groupChatPreviews[a.id]?.created_at || a.created_at || '') || 0;
    const timeB = Date.parse(state.groupChatPreviews[b.id]?.created_at || b.created_at || '') || 0;
    return timeB - timeA || (a.name || '').localeCompare(b.name || '');
  });

  groups.forEach((group) => {
    const preview = state.groupChatPreviews[group.id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-friend-button';
    button.dataset.groupId = group.id;
    const isActive = state.activeChatType === 'group' && state.activeChatGroupId === group.id;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-current', isActive ? 'true' : 'false');

    const avatar = document.createElement('div');
    avatar.className = 'chat-group-avatar';
    avatar.innerHTML = isPremium
      ? '<i data-lucide="users" style="width: 18px; height: 18px;"></i>'
      : '<i data-lucide="lock" style="width: 16px; height: 16px;"></i>';

    const details = document.createElement('span');
    details.className = 'chat-friend-details';
    const name = document.createElement('strong');
    name.textContent = group.name;
    const lastMessage = document.createElement('span');
    lastMessage.className = 'chat-friend-preview';
    if (!isPremium) {
      lastMessage.textContent = 'Renew Premium to unlock';
    } else if (preview) {
      const senderLabel = preview.sender_id === state.userId
        ? 'You'
        : (getGroupMemberDisplayName(group, preview.sender_id) || 'Member');
      lastMessage.textContent = `${senderLabel}: ${preview.content}`;
    } else {
      const memberCount = (group.members || []).length;
      lastMessage.textContent = `${memberCount} Premium member${memberCount === 1 ? '' : 's'}`;
    }
    details.append(name, lastMessage);

    const time = document.createElement('time');
    time.className = 'chat-friend-time';
    if (isPremium && preview) {
      time.dateTime = preview.created_at;
      time.textContent = formatChatTimestamp(preview.created_at);
    }

    button.append(avatar, details, time);
    chatGroupsList.appendChild(button);
  });
}

function getGroupMemberDisplayName(group, userId) {
  if (userId === state.userId) return 'You';
  const member = (group?.members || []).find(m => m.user_id === userId);
  if (member?.profile) return member.profile.display_name || member.profile.username || 'Member';
  if (state.friends[userId]) return state.friends[userId].name;
  return 'Member';
}

function renderChatFriends() {
  renderChatGroups();
  chatFriendsList.replaceChildren();
  const friends = [...state.friendsData];
  if (friends.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'chat-friends-empty';
    empty.textContent = 'Add friends to start a conversation.';
    chatFriendsList.appendChild(empty);
    reloadIcons();
    return;
  }

  friends.sort((friendA, friendB) => {
    const timeA = Date.parse(state.chatPreviews[friendA.id]?.created_at || '') || 0;
    const timeB = Date.parse(state.chatPreviews[friendB.id]?.created_at || '') || 0;
    const nameA = friendA.display_name || friendA.username || 'Friend';
    const nameB = friendB.display_name || friendB.username || 'Friend';
    return timeB - timeA || nameA.localeCompare(nameB);
  });

  friends.forEach((friend) => {
    const preview = state.chatPreviews[friend.id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-friend-button';
    button.dataset.friendId = friend.id;
    const isActive = state.activeChatType === 'dm' && state.activeChatFriendId === friend.id;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-current', isActive ? 'true' : 'false');

    const avatar = document.createElement('img');
    avatar.className = 'chat-friend-avatar';
    avatar.src = normalizeAvatarUrl(friend.avatar_url || state.avatar);
    avatar.alt = '';

    const details = document.createElement('span');
    details.className = 'chat-friend-details';
    const name = document.createElement('strong');
    name.textContent = friend.display_name || friend.username || 'Friend';
    if (isProfilePremium(friend)) {
      const crown = document.createElement('span');
      crown.className = 'premium-crown-badge';
      crown.title = 'ArcTime Premium';
      crown.innerHTML = '<i data-lucide="crown" style="width: 11px; height: 11px;"></i>';
      name.appendChild(crown);
    }
    const lastMessage = document.createElement('span');
    lastMessage.className = 'chat-friend-preview';
    if (preview) {
      lastMessage.textContent = `${preview.sender_id === state.userId ? 'You: ' : ''}${preview.content}`;
    } else {
      lastMessage.textContent = 'Start a conversation';
    }
    details.append(name, lastMessage);

    const time = document.createElement('time');
    time.className = 'chat-friend-time';
    if (preview) {
      time.dateTime = preview.created_at;
      time.textContent = formatChatTimestamp(preview.created_at);
    }

    button.append(avatar, details, time);
    chatFriendsList.appendChild(button);
  });
  reloadIcons();
}

function formatChatTimestamp(timestamp) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

async function loadChatPreviews() {
  if (!state.userId) return;

  // Refresh group chats & their latest previews
  const groupRes = await arctimeGetGroupChats();
  if (!groupRes.error && groupRes.data) {
    state.groupChats = groupRes.data;
    if (isCurrentUserPremium() && state.groupChats.length > 0) {
      const groupIds = state.groupChats.map(g => g.id);
      const { data: recentGroupMsgs } = await arctimeGetRecentGroupMessages(groupIds);
      const updatedGroupPreviews = {};
      (recentGroupMsgs || []).forEach((msg) => {
        if (!updatedGroupPreviews[msg.group_id]) {
          updatedGroupPreviews[msg.group_id] = msg;
        }
      });
      state.groupChatPreviews = updatedGroupPreviews;
    }
  }

  if (state.friendsData.length === 0) {
    renderChatFriends();
    return;
  }
  let result;
  try {
    result = await arctimeGetRecentMessages(state.userId);
  } catch (loadError) {
    console.error('Failed to load chat previews:', loadError);
    showToast('Failed to load chats: ' + loadError.message, 'info');
    return;
  }
  const { data, error } = result;
  if (error) {
    console.error('Failed to load chat previews:', error);
    showToast('Failed to load chats. Run chat-migration.sql in Supabase: ' + error.message, 'info');
    return;
  }

  const updatedPreviews = {};
  (data || []).forEach((message) => {
    const friendId = message.sender_id === state.userId ? message.recipient_id : message.sender_id;
    if (state.friends[friendId] && !updatedPreviews[friendId]) {
      updatedPreviews[friendId] = message;
    }
  });
  Object.entries(state.chatPreviews).forEach(([friendId, message]) => {
    const updated = updatedPreviews[friendId];
    if (!updated || Date.parse(message.created_at) > Date.parse(updated.created_at)) {
      if (state.friends[friendId]) updatedPreviews[friendId] = message;
    }
  });
  state.chatPreviews = updatedPreviews;
  renderChatFriends();
}

async function selectChatFriend(friendId) {
  const friend = state.friendsData.find((candidate) => candidate.id === friendId);
  if (!friend) return;

  state.activeChatType = 'dm';
  state.activeChatFriendId = friendId;
  state.activeChatGroupId = null;
  state.chatMessages = [];
  state.chatMessagesOffset = 0;
  state.chatHasMoreMessages = false;
  loadOlderMessagesBtn.style.display = 'none';
  chatThreadEmpty.style.display = 'none';
  chatThread.style.display = 'flex';
  chatsWrapper.classList.add('has-active-chat');
  if (chatPremiumLockBanner) chatPremiumLockBanner.style.display = 'none';
  chatMessagesList.style.display = 'flex';
  chatMessageForm.style.display = 'flex';
  chatThreadAvatar.style.display = 'block';
  if (chatThreadGroupIcon) chatThreadGroupIcon.style.display = 'none';
  if (chatGroupActions) chatGroupActions.style.display = 'none';
  chatThreadAvatar.src = normalizeAvatarUrl(friend.avatar_url || state.avatar);
  chatThreadAvatar.alt = '';
  chatThreadName.textContent = friend.display_name || friend.username || 'Friend';
  if (chatThreadSubtitle) {
    chatThreadSubtitle.textContent = isProfilePremium(friend) ? 'ArcTime Premium Friend' : 'Friend';
  }
  chatMessagesList.textContent = 'Loading messages...';
  renderChatFriends();
  await loadChatMessages(friendId, true);
}

async function selectGroupChat(groupId) {
  const group = (state.groupChats || []).find(g => g.id === groupId);
  if (!group) return;

  state.activeChatType = 'group';
  state.activeChatGroupId = groupId;
  state.activeChatFriendId = null;
  state.chatMessages = [];
  state.chatMessagesOffset = 0;
  state.chatHasMoreMessages = false;
  loadOlderMessagesBtn.style.display = 'none';
  chatThreadEmpty.style.display = 'none';
  chatThread.style.display = 'flex';
  chatsWrapper.classList.add('has-active-chat');
  chatThreadAvatar.style.display = 'none';
  if (chatThreadGroupIcon) chatThreadGroupIcon.style.display = 'flex';
  chatThreadName.textContent = group.name;

  const memberCount = (group.members || []).length;
  if (chatThreadSubtitle) {
    chatThreadSubtitle.textContent = `Premium Group · ${memberCount} member${memberCount === 1 ? '' : 's'}`;
  }

  if (!isCurrentUserPremium()) {
    if (chatGroupActions) chatGroupActions.style.display = 'none';
    if (chatPremiumLockBanner) chatPremiumLockBanner.style.display = 'flex';
    chatMessagesList.style.display = 'none';
    chatMessageForm.style.display = 'none';
    renderChatFriends();
    reloadIcons();
    return;
  }

  if (chatPremiumLockBanner) chatPremiumLockBanner.style.display = 'none';
  if (chatGroupActions) chatGroupActions.style.display = 'flex';
  const isGroupOwner = group.created_by === state.userId;
  const deleteGroupBtn = document.getElementById('deleteGroupBtn');
  const leaveGroupBtn = document.getElementById('leaveGroupBtn');
  if (deleteGroupBtn) deleteGroupBtn.style.display = isGroupOwner ? 'inline-flex' : 'none';
  if (leaveGroupBtn) leaveGroupBtn.style.display = isGroupOwner ? 'none' : 'inline-flex';
  chatMessagesList.style.display = 'flex';
  chatMessageForm.style.display = 'flex';
  chatMessagesList.textContent = 'Loading group messages...';
  renderChatFriends();
  await loadGroupChatMessages(groupId, true);
  reloadIcons();
}

async function loadGroupChatMessages(groupId, initialLoad) {
  const offset = initialLoad ? 0 : state.chatMessagesOffset;
  const previousHeight = chatMessagesList.scrollHeight;
  const previousScrollTop = chatMessagesList.scrollTop;
  if (initialLoad) chatMessagesList.textContent = 'Loading group messages...';

  const { data, error } = await arctimeGetGroupMessages(groupId, offset, 50);
  if (state.activeChatType !== 'group' || state.activeChatGroupId !== groupId) return;
  if (error) {
    if (initialLoad) chatMessagesList.textContent = 'Unable to load group messages.';
    showToast('Failed to load group messages: ' + error.message, 'info');
    return;
  }

  const fetchedMessages = data || [];
  if (initialLoad) {
    const fetchedIds = new Set(fetchedMessages.map(m => m.id));
    const liveMessages = state.chatMessages.filter(m => !fetchedIds.has(m.id));
    state.chatMessages = [...fetchedMessages, ...liveMessages];
    state.chatMessages.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    state.chatMessagesOffset = Math.max(state.chatMessagesOffset, fetchedMessages.length + liveMessages.length);
  } else {
    const loadedIds = new Set(state.chatMessages.map(m => m.id));
    const olderMessages = fetchedMessages.filter(m => !loadedIds.has(m.id));
    state.chatMessages = [...olderMessages, ...state.chatMessages];
    state.chatMessagesOffset += olderMessages.length;
  }

  state.chatHasMoreMessages = fetchedMessages.length === 50;
  loadOlderMessagesBtn.style.display = state.chatHasMoreMessages ? 'inline-flex' : 'none';
  renderChatMessages();

  if (initialLoad) {
    chatMessagesList.scrollTop = chatMessagesList.scrollHeight;
  } else {
    chatMessagesList.scrollTop = chatMessagesList.scrollHeight - previousHeight + previousScrollTop;
  }
}

async function loadChatMessages(friendId, initialLoad) {
  const offset = initialLoad ? 0 : state.chatMessagesOffset;
  const previousHeight = chatMessagesList.scrollHeight;
  const previousScrollTop = chatMessagesList.scrollTop;
  if (initialLoad) chatMessagesList.textContent = 'Loading messages...';

  let result;
  try {
    result = await arctimeGetMessagesBetween(state.userId, friendId, offset, 50);
  } catch (loadError) {
    if (state.activeChatFriendId !== friendId) return;
    console.error('Failed to load chat messages:', loadError);
    if (initialLoad) chatMessagesList.textContent = 'Unable to load messages. Check the chat database setup.';
    showToast('Failed to load messages: ' + loadError.message, 'info');
    return;
  }
  const { data, error } = result;
  if (state.activeChatFriendId !== friendId) return;
  if (error) {
    console.error('Failed to load chat messages:', error);
    if (initialLoad) chatMessagesList.textContent = 'Unable to load messages. Check the chat database setup.';
    showToast('Failed to load messages: ' + error.message, 'info');
    return;
  }

  const fetchedMessages = data || [];
  if (initialLoad) {
    const fetchedIds = new Set(fetchedMessages.map((message) => message.id));
    const liveMessages = state.chatMessages.filter((message) => !fetchedIds.has(message.id));
    state.chatMessages = [...fetchedMessages, ...liveMessages];
    state.chatMessages.sort((messageA, messageB) =>
      Date.parse(messageA.created_at) - Date.parse(messageB.created_at)
    );
    state.chatMessagesOffset = Math.max(
      state.chatMessagesOffset,
      fetchedMessages.length + liveMessages.length
    );
  } else {
    const loadedIds = new Set(state.chatMessages.map((message) => message.id));
    const olderMessages = fetchedMessages.filter((message) => !loadedIds.has(message.id));
    state.chatMessages = [...olderMessages, ...state.chatMessages];
    state.chatMessagesOffset += olderMessages.length;
  }
  state.chatHasMoreMessages = fetchedMessages.length === 50;
  loadOlderMessagesBtn.style.display = state.chatHasMoreMessages ? 'inline-flex' : 'none';
  renderChatMessages();

  if (initialLoad) {
    chatMessagesList.scrollTop = chatMessagesList.scrollHeight;
  } else {
    chatMessagesList.scrollTop = chatMessagesList.scrollHeight - previousHeight + previousScrollTop;
  }
}

function renderChatMessages() {
  chatMessagesList.replaceChildren();
  if (state.chatMessages.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'chat-no-messages';
    empty.textContent = 'No messages yet. Send the first one.';
    chatMessagesList.appendChild(empty);
    return;
  }

  const activeGroup = state.activeChatType === 'group'
    ? (state.groupChats || []).find(g => g.id === state.activeChatGroupId)
    : null;

  state.chatMessages.forEach((message) => {
    const row = document.createElement('div');
    const sentByCurrentUser = message.sender_id === state.userId;
    row.className = `chat-message-row ${sentByCurrentUser ? 'sent' : 'received'}`;

    const bubble = document.createElement('div');
    bubble.className = 'chat-message-bubble';
    if (activeGroup && !sentByCurrentUser) {
      const senderName = document.createElement('span');
      senderName.className = 'chat-message-sender';
      senderName.textContent = getGroupMemberDisplayName(activeGroup, message.sender_id);
      bubble.appendChild(senderName);
    }
    appendChatMessageContent(bubble, message.content);
    const time = document.createElement('time');
    time.className = 'chat-message-time';
    time.dateTime = message.created_at;
    time.textContent = formatChatTimestamp(message.created_at);
    bubble.appendChild(time);
    row.appendChild(bubble);
    chatMessagesList.appendChild(row);
  });
}

function handleRealtimeGroupMessage(payload) {
  const message = payload?.new;
  if (!message || !state.userId || !isCurrentUserPremium()) return;
  const groupId = message.group_id;
  if (!groupId) return;

  const currentPreview = state.groupChatPreviews[groupId];
  if (!currentPreview || Date.parse(message.created_at) >= Date.parse(currentPreview.created_at)) {
    state.groupChatPreviews[groupId] = message;
  }
  renderChatGroups();

  if (state.activeChatType !== 'group' || state.activeChatGroupId !== groupId) return;
  if (!state.chatMessages.some(existing => existing.id === message.id)) {
    const distanceFromBottom =
      chatMessagesList.scrollHeight - chatMessagesList.scrollTop - chatMessagesList.clientHeight;
    const wasNearBottom = distanceFromBottom <= 80;
    const previousScrollTop = chatMessagesList.scrollTop;
    const sentByCurrentUser = message.sender_id === state.userId;

    state.chatMessages.push(message);
    state.chatMessages.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    state.chatMessagesOffset += 1;
    renderChatMessages();
    if (sentByCurrentUser || wasNearBottom) {
      chatMessagesList.scrollTop = chatMessagesList.scrollHeight;
    } else {
      chatMessagesList.scrollTop = previousScrollTop;
    }
  }
}

function handleRealtimeChatMessage(payload) {
  const message = payload?.new;
  if (!message || !state.userId) return;
  const friendId = message.sender_id === state.userId ? message.recipient_id : message.sender_id;
  if (!state.friends[friendId]) return;

  const currentPreview = state.chatPreviews[friendId];
  if (!currentPreview || Date.parse(message.created_at) >= Date.parse(currentPreview.created_at)) {
    state.chatPreviews[friendId] = message;
  }
  renderChatFriends();

  if (state.activeChatFriendId !== friendId) return;
  if (!state.chatMessages.some((existing) => existing.id === message.id)) {
    const distanceFromBottom =
      chatMessagesList.scrollHeight - chatMessagesList.scrollTop - chatMessagesList.clientHeight;
    const wasNearBottom = distanceFromBottom <= 80;
    const previousScrollTop = chatMessagesList.scrollTop;
    const sentByCurrentUser = message.sender_id === state.userId;

    state.chatMessages.push(message);
    state.chatMessages.sort((messageA, messageB) =>
      Date.parse(messageA.created_at) - Date.parse(messageB.created_at)
    );
    state.chatMessagesOffset += 1;
    renderChatMessages();
    if (sentByCurrentUser || wasNearBottom) {
      chatMessagesList.scrollTop = chatMessagesList.scrollHeight;
    } else {
      chatMessagesList.scrollTop = previousScrollTop;
    }
  }
}

function closeChatConversation() {
  state.activeChatType = null;
  state.activeChatFriendId = null;
  state.activeChatGroupId = null;
  state.chatMessages = [];
  state.chatMessagesOffset = 0;
  state.chatHasMoreMessages = false;
  chatThread.style.display = 'none';
  chatThreadEmpty.style.display = 'flex';
  chatsWrapper.classList.remove('has-active-chat');
  renderChatFriends();
}

// -------------------------------------------------------------
// ARCTIME PREMIUM (£5/month) VIEW, CHECKOUT & GROUP CHAT MODALS
// -------------------------------------------------------------

function renderPremiumView() {
  const statusBanner = document.getElementById('premiumStatusBanner');
  const modeBadge = document.getElementById('premiumBillingModeBadge');
  const checkoutBtn = document.getElementById('openPremiumCheckoutBtn');
  const manageActions = document.getElementById('premiumManageActions');
  const cancelBtn = document.getElementById('cancelPremiumBtn');
  const simulateExpireBtn = document.getElementById('simulateExpirePremiumBtn');
  const friendsSummary = document.getElementById('premiumFriendsSummaryText');
  if (!statusBanner) return;

  const billingMode = typeof arctimeGetBillingMode === 'function' ? arctimeGetBillingMode() : 'preview';
  if (modeBadge) {
    modeBadge.textContent = billingMode === 'stripe' ? 'LIVE STRIPE GBP' : 'PREVIEW BILLING';
  }

  const sub = state.subscription;
  const active = isCurrentUserPremium();
  const isComplimentary = state.isAdmin || isComplimentarySubscription(sub);
  const renewalDateStr = sub?.current_period_end
    ? new Date(sub.current_period_end).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : '';

  statusBanner.classList.remove('active', 'expired');

  if (state.premiumSchemaMissing) {
    statusBanner.classList.add('expired');
    statusBanner.innerHTML = '<strong>Database setup needed</strong><span>Run <code>premium-migration.sql</code> in your Supabase SQL Editor to enable £5/month subscriptions, group chats, and period schedules.</span>';
  } else if (state.isAdmin) {
    statusBanner.classList.add('active');
    statusBanner.innerHTML = '<strong>ArcTime Admin &amp; Premium Active</strong><span>Permanent complimentary owner access — full Premium Group Chats, Blocked-Time Periods, and Admin controls enabled.</span>';
  } else if (isComplimentary) {
    statusBanner.classList.add('active');
    statusBanner.innerHTML = '<strong>ArcTime Premium Active (Complimentary)</strong><span>Permanent complimentary Premium access granted for this account — no Stripe billing required.</span>';
  } else if (active) {
    statusBanner.classList.add('active');
    const cancelNote = sub?.cancel_at_period_end
      ? `Cancels on ${renewalDateStr} — you keep full Premium access until then.`
      : `Active £5/month plan · Next billing date: ${renewalDateStr || '1 month from today'}.`;
    statusBanner.innerHTML = `<strong>ArcTime Premium Active</strong><span>${cancelNote}</span>`;
  } else if (sub && (sub.status === 'expired' || sub.status === 'canceled')) {
    statusBanner.classList.add('expired');
    statusBanner.innerHTML = '<strong>Subscription Expired</strong><span>Your past group chats and period schedules are safely kept. Renew for £5/month to unlock them again.</span>';
  } else {
    statusBanner.innerHTML = '<strong>Current Plan: Free</strong><span>Upgrade for £5/month to unlock Premium-to-Premium Group Chats and Blocked-Time Period Schedules.</span>';
  }

  if (checkoutBtn) {
    checkoutBtn.style.display = active && !sub?.cancel_at_period_end ? 'none' : 'inline-flex';
    checkoutBtn.innerHTML = `<i data-lucide="crown" aria-hidden="true"></i> ${
      sub && !active ? 'Renew Premium — £5/mo' : 'Upgrade to Premium — £5/mo'
    }`;
  }

  if (manageActions) {
    manageActions.style.display = active && !isComplimentary ? 'flex' : 'none';
  }
  if (cancelBtn) {
    cancelBtn.style.display = active && !isComplimentary && !sub?.cancel_at_period_end ? 'block' : 'none';
    cancelBtn.textContent = billingMode === 'stripe' ? 'Manage Billing in Stripe' : 'Cancel at Period End';
  }
  if (simulateExpireBtn) {
    simulateExpireBtn.style.display = active && !isComplimentary && billingMode === 'preview' ? 'block' : 'none';
  }

  if (friendsSummary) {
    const { premiumFriends } = partitionFriendsByPremium(state.friendsData);
    const totalFriends = state.friendsData.length;
    friendsSummary.textContent = totalFriends > 0
      ? `${premiumFriends.length} of your ${totalFriends} friend${totalFriends === 1 ? '' : 's'} currently have ArcTime Premium and can join your group chats & view your period schedules.`
      : 'Add friends to see who has ArcTime Premium. Powered by Stripe Checkout & Customer Portal for £5/month GBP.';
  }

  renderPremiumAdminPanel();
  reloadIcons();
}

async function renderPremiumAdminPanel() {
  const panel = document.getElementById('premiumAdminPanel');
  const list = document.getElementById('adminComplimentaryUsersList');
  if (!panel || !list) return;

  if (!state.isAdmin) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display = 'flex';
  const { data: users, error } = await arctimeAdminListComplimentaryUsers();
  if (error) {
    list.innerHTML = '<p style="font-size: 12px; color: var(--text-muted); margin: 0;">Run <code>admin-launch-migration.sql</code> in Supabase to enable Admin controls.</p>';
    return;
  }

  list.replaceChildren();
  if (!users || users.length === 0) {
    const empty = document.createElement('p');
    empty.style.fontSize = '12px';
    empty.style.color = 'var(--text-muted)';
    empty.style.margin = '0';
    empty.textContent = 'No complimentary Premium accounts yet.';
    list.appendChild(empty);
    return;
  }

  users.forEach((u) => {
    const row = document.createElement('div');
    row.className = 'admin-user-row';

    const meta = document.createElement('div');
    meta.className = 'admin-user-meta';
    const nameEl = document.createElement('strong');
    nameEl.textContent = u.display_name || u.username;
    const handleEl = document.createElement('span');
    handleEl.style.color = 'var(--text-muted)';
    handleEl.textContent = `@${u.username}`;
    meta.append(nameEl, handleEl);

    if (u.is_admin) {
      const pill = document.createElement('span');
      pill.className = 'admin-pill-badge';
      pill.textContent = 'ADMIN';
      meta.appendChild(pill);
    } else {
      const pill = document.createElement('span');
      pill.className = 'premium-pill-mini';
      pill.textContent = 'COMPLIMENTARY';
      meta.appendChild(pill);
    }

    row.appendChild(meta);

    if (!u.is_admin) {
      const revokeBtn = document.createElement('button');
      revokeBtn.type = 'button';
      revokeBtn.className = 'admin-revoke-btn';
      revokeBtn.textContent = 'Revoke';
      revokeBtn.addEventListener('click', async () => {
        revokeBtn.disabled = true;
        const { error: revErr } = await arctimeAdminSetComplimentaryPremium(u.username, false);
        if (revErr) {
          showToast('Failed to revoke: ' + revErr.message, 'info');
          revokeBtn.disabled = false;
          return;
        }
        showToast(`Revoked complimentary Premium from @${u.username}.`, 'info');
        await renderPremiumAdminPanel();
      });
      row.appendChild(revokeBtn);
    }

    list.appendChild(row);
  });
}

document.getElementById('adminGrantPremiumForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.isAdmin) return;
  const input = document.getElementById('adminGrantUsernameInput');
  const btn = document.getElementById('adminGrantPremiumBtn');
  const handle = input?.value?.trim() || '';
  if (!handle) return;

  if (btn) btn.disabled = true;
  try {
    const { error } = await arctimeAdminSetComplimentaryPremium(handle, true);
    if (error) {
      showToast(error.message, 'info');
      return;
    }
    if (input) input.value = '';
    showToast(`Granted complimentary Premium to @${handle.replace(/^@+/, '')}!`, 'success');
    await refreshSubscriptionAndPremiumData();
  } finally {
    if (btn) btn.disabled = false;
  }
});

function openPremiumCheckoutModal() {
  const modal = document.getElementById('premiumCheckoutModal');
  if (!modal) return;
  const billingMode = typeof arctimeGetBillingMode === 'function' ? arctimeGetBillingMode() : 'preview';
  if (billingMode === 'stripe') {
    handleStartStripeCheckout();
    return;
  }
  const nameInput = document.getElementById('checkoutCardName');
  if (nameInput && !nameInput.value) nameInput.value = state.username || '';
  modal.classList.add('open');
  reloadIcons();
}

function closePremiumCheckoutModal() {
  const modal = document.getElementById('premiumCheckoutModal');
  if (modal) modal.classList.remove('open');
}

async function handleStartStripeCheckout() {
  const btn = document.getElementById('openPremiumCheckoutBtn');
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await arctimeStartPremiumCheckout();
    if (error) {
      showToast('Checkout error: ' + error.message, 'info');
      return;
    }
    if (data?.url) {
      window.location.href = data.url;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

document.getElementById('openPremiumCheckoutBtn')?.addEventListener('click', openPremiumCheckoutModal);
document.getElementById('closePremiumCheckoutBtn')?.addEventListener('click', closePremiumCheckoutModal);
document.getElementById('cancelPremiumCheckoutBtn')?.addEventListener('click', closePremiumCheckoutModal);
document.getElementById('chatRenewPremiumBtn')?.addEventListener('click', openPremiumView);
document.getElementById('premiumGoToChatsBtn')?.addEventListener('click', () => toggleViewMode('chats'));
document.getElementById('premiumGoToCalendarBtn')?.addEventListener('click', () => toggleViewMode('calendar'));

document.getElementById('premiumCheckoutForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const confirmBtn = document.getElementById('confirmPremiumCheckoutBtn');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Activating...';
  }
  try {
    const { error } = await arctimeStartPremiumCheckout();
    if (error) {
      showToast(error.message, 'info');
      return;
    }
    closePremiumCheckoutModal();
    await refreshSubscriptionAndPremiumData();
    addNotification('ArcTime Premium Active', 'Welcome to ArcTime Premium (£5/mo)! Group chats and blocked-time periods are unlocked.', 'success');
    showToast('ArcTime Premium (£5/mo) activated!', 'success');
  } finally {
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<i data-lucide="crown" style="width: 15px; height: 15px;"></i> Activate Premium (£5/mo)';
      reloadIcons();
    }
  }
});

document.getElementById('cancelPremiumBtn')?.addEventListener('click', async () => {
  const { data, error, mode } = await arctimeCancelPremiumSubscription();
  if (error) {
    showToast('Failed to update subscription: ' + error.message, 'info');
    return;
  }
  if (mode === 'stripe' && data?.url) {
    window.location.href = data.url;
    return;
  }
  await refreshSubscriptionAndPremiumData();
  showToast('Subscription set to cancel at the end of the billing period.', 'info');
});

document.getElementById('simulateExpirePremiumBtn')?.addEventListener('click', async () => {
  const { error } = await arctimeExpirePreviewPremium();
  if (error) {
    showToast('Failed to simulate expiry: ' + error.message, 'info');
    return;
  }
  await refreshSubscriptionAndPremiumData();
  showToast('Preview: Subscription set to expired. Group chats & periods are now locked until renewal.', 'info');
});

// Group Chat Modals (Premium-to-Premium only)
function openCreateGroupModal() {
  if (!isCurrentUserPremium()) {
    showToast('ArcTime Premium (£5/mo) is required to create group chats.', 'info');
    openPremiumView();
    return;
  }
  const modal = document.getElementById('createGroupChatModal');
  const list = document.getElementById('createGroupMembersList');
  const nameInput = document.getElementById('groupChatNameInput');
  if (!modal || !list) return;

  if (nameInput) nameInput.value = '';
  list.replaceChildren();

  const { premiumFriends, nonPremiumFriends } = partitionFriendsByPremium(state.friendsData);
  if (state.friendsData.length === 0) {
    const empty = document.createElement('p');
    empty.style.fontSize = '12px';
    empty.style.color = 'var(--text-muted)';
    empty.textContent = 'Add friends first before creating a group chat.';
    list.appendChild(empty);
  } else {
    premiumFriends.forEach((friend) => {
      const label = document.createElement('label');
      label.className = 'group-member-option';
      label.innerHTML = `
        <span class="group-member-option-left">
          <input type="checkbox" name="groupChatFriend" value="${friend.id}">
          <img src="${normalizeAvatarUrl(friend.avatar_url || state.avatar)}" alt="">
          <span>${friend.display_name || friend.username}</span>
        </span>
        <span class="premium-pill-mini">PREMIUM</span>
      `;
      list.appendChild(label);
    });
    nonPremiumFriends.forEach((friend) => {
      const row = document.createElement('div');
      row.className = 'group-member-option disabled';
      row.innerHTML = `
        <span class="group-member-option-left">
          <input type="checkbox" disabled>
          <img src="${normalizeAvatarUrl(friend.avatar_url || state.avatar)}" alt="">
          <span>${friend.display_name || friend.username}</span>
        </span>
        <span style="font-size: 10px; color: var(--text-muted);">Requires Premium</span>
      `;
      list.appendChild(row);
    });
  }

  modal.classList.add('open');
  reloadIcons();
}

function closeCreateGroupModal() {
  document.getElementById('createGroupChatModal')?.classList.remove('open');
}

document.getElementById('openCreateGroupBtn')?.addEventListener('click', openCreateGroupModal);
document.getElementById('closeCreateGroupModalBtn')?.addEventListener('click', closeCreateGroupModal);
document.getElementById('cancelCreateGroupBtn')?.addEventListener('click', closeCreateGroupModal);

document.getElementById('createGroupChatForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isCurrentUserPremium()) {
    closeCreateGroupModal();
    openPremiumView();
    return;
  }

  const name = document.getElementById('groupChatNameInput')?.value?.trim() || '';
  if (!name) return;

  const selectedIds = Array.from(
    document.querySelectorAll('input[name="groupChatFriend"]:checked')
  ).map(cb => cb.value);

  const submitBtn = document.getElementById('submitCreateGroupBtn');
  if (submitBtn) submitBtn.disabled = true;
  try {
    const { data: created, error } = await arctimeCreateGroupChat(name, state.userId, selectedIds);
    if (error && !created) {
      showToast('Failed to create group chat: ' + error.message, 'info');
      return;
    }
    if (error) {
      showToast(error.message, 'info');
    } else {
      showToast(`Created Premium group "${name}"!`, 'success');
    }
    closeCreateGroupModal();
    await loadChatPreviews();
    if (created?.id) {
      await selectGroupChat(created.id);
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

function openAddGroupMemberModal() {
  const group = (state.groupChats || []).find(g => g.id === state.activeChatGroupId);
  if (!group || !isCurrentUserPremium()) return;

  const modal = document.getElementById('addGroupMemberModal');
  const list = document.getElementById('addGroupMemberList');
  if (!modal || !list) return;

  const existingIds = new Set((group.members || []).map(m => m.user_id));
  const candidates = state.friendsData.filter(f => !existingIds.has(f.id));
  const { premiumFriends, nonPremiumFriends } = partitionFriendsByPremium(candidates);

  list.replaceChildren();
  if (candidates.length === 0) {
    const empty = document.createElement('p');
    empty.style.fontSize = '12px';
    empty.style.color = 'var(--text-muted)';
    empty.textContent = 'All of your friends are already in this group.';
    list.appendChild(empty);
  } else {
    premiumFriends.forEach((friend) => {
      const row = document.createElement('div');
      row.className = 'group-member-option';
      row.innerHTML = `
        <span class="group-member-option-left">
          <img src="${normalizeAvatarUrl(friend.avatar_url || state.avatar)}" alt="">
          <span>${friend.display_name || friend.username}</span>
        </span>
      `;
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'periods-upgrade-link';
      addBtn.textContent = 'Add';
      addBtn.addEventListener('click', async () => {
        addBtn.disabled = true;
        const { error } = await arctimeAddGroupChatMember(group.id, friend.id);
        if (error) {
          showToast('Could not add member (must have active Premium): ' + error.message, 'info');
          addBtn.disabled = false;
          return;
        }
        showToast(`Added ${friend.display_name || friend.username} to ${group.name}!`, 'success');
        modal.classList.remove('open');
        await loadChatPreviews();
        await selectGroupChat(group.id);
      });
      row.appendChild(addBtn);
      list.appendChild(row);
    });
    nonPremiumFriends.forEach((friend) => {
      const row = document.createElement('div');
      row.className = 'group-member-option disabled';
      row.innerHTML = `
        <span class="group-member-option-left">
          <img src="${normalizeAvatarUrl(friend.avatar_url || state.avatar)}" alt="">
          <span>${friend.display_name || friend.username}</span>
        </span>
        <span style="font-size: 10px; color: var(--text-muted);">Requires Premium</span>
      `;
      list.appendChild(row);
    });
  }

  modal.classList.add('open');
}

document.getElementById('addGroupMemberBtn')?.addEventListener('click', openAddGroupMemberModal);
document.getElementById('closeAddGroupMemberBtn')?.addEventListener('click', () => {
  document.getElementById('addGroupMemberModal')?.classList.remove('open');
});
document.getElementById('cancelAddGroupMemberBtn')?.addEventListener('click', () => {
  document.getElementById('addGroupMemberModal')?.classList.remove('open');
});

document.getElementById('deleteGroupBtn')?.addEventListener('click', async () => {
  const groupId = state.activeChatGroupId;
  const group = (state.groupChats || []).find(g => g.id === groupId);
  if (!groupId || !group || !state.userId) return;

  const confirmed = window.confirm(
    `Delete group chat "${group.name}" for all members? All messages in this group will be permanently removed.`
  );
  if (!confirmed) return;

  const deleteBtn = document.getElementById('deleteGroupBtn');
  if (deleteBtn) deleteBtn.disabled = true;
  try {
    const { error } = await arctimeDeleteGroupChat(groupId);
    if (error) {
      showToast('Failed to delete group: ' + error.message, 'info');
      return;
    }
    state.groupChats = (state.groupChats || []).filter(g => g.id !== groupId);
    delete state.groupChatPreviews[groupId];
    showToast(`Deleted group chat "${group.name}".`, 'info');
    closeChatConversation();
    await loadChatPreviews();
  } finally {
    if (deleteBtn) deleteBtn.disabled = false;
  }
});

document.getElementById('leaveGroupBtn')?.addEventListener('click', async () => {
  const groupId = state.activeChatGroupId;
  if (!groupId || !state.userId) return;
  const { error } = await arctimeLeaveGroupChat(groupId, state.userId);
  if (error) {
    showToast('Failed to leave group: ' + error.message, 'info');
    return;
  }
  showToast('Left group chat.', 'info');
  closeChatConversation();
  await loadChatPreviews();
});

// Periods Editor Buttons in Booking Modal
document.getElementById('addPeriodRowBtn')?.addEventListener('click', () => {
  if (!isCurrentUserPremium()) {
    closeBookingModal();
    openPremiumView();
    return;
  }
  addPeriodEditorRow();
});

document.getElementById('bookingUpgradePremiumBtn')?.addEventListener('click', () => {
  closeBookingModal();
  openPremiumView();
});

// Update Navbar Notification Badge
function updateBadgeDisplay() {
  const count = state.incomingRequests.length;
  if (count === 0) {
    pendingRequestsBadge.style.display = 'none';
  } else {
    pendingRequestsBadge.style.display = 'flex';
    pendingRequestsBadge.textContent = count;
  }
}



// Render Friends Hub Sub-Sections
function renderFriendsHub() {
  updateBadgeDisplay();
  renderDirectory();
  renderPendingRequests();
}

// Render connected friends directory
function renderDirectory() {
  directoryContainer.innerHTML = '';
  const friendsList = Object.values(state.friends);
  
  if (friendsList.length === 0) {
    directoryContainer.innerHTML = `
      <div style="font-size: 13px; color: var(--text-muted); text-align: center; padding: 32px; border: 1px dashed var(--border-color); border-radius: 12px; grid-column: span 2;">
        No friends connected yet. Send or accept friend requests to share timetables!
      </div>
    `;
    return;
  }
  
  friendsList.forEach(friend => {
    const div = document.createElement('div');
    div.style.display = 'flex';
    div.style.flexDirection = 'column';
    div.style.gap = '12px';
    div.style.padding = '14px 16px';
    div.style.background = 'rgba(255,255,255,0.02)';
    div.style.border = '1px solid var(--border-light)';
    div.style.borderRadius = '12px';
    
    const statusDotColor = friend.statusType === 'free' ? 'var(--color-free)' : (friend.statusType === 'away' ? 'var(--color-away)' : 'var(--color-busy)');
    
    div.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="position: relative;">
            <img src="${friend.avatar}" style="width: 42px; height: 42px; border-radius: 50%; object-fit: cover; border: 1px solid rgba(255,255,255,0.1);">
            <span class="status-dot-indicator" style="position: absolute; bottom: 0; right: 0; width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--bg-surface); background-color: ${statusDotColor}"></span>
          </div>
          <div style="display: flex; flex-direction: column;">
            <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">${friend.name}</span>
            <span style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
              @${friend.username} <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:${friend.color};"></span>
            </span>
          </div>
        </div>
        <button class="remove-friend-btn" style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); color: #ef4444; border-radius: 8px; padding: 6px; cursor: pointer; display: flex; align-items: center; transition: all 0.2s;" title="Remove Friend">
          <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
        </button>
      </div>
      
      <!-- Status Modifier Row -->
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; background: rgba(0, 0, 0, 0.15); padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-color);">
        <div style="display: flex; align-items: center; gap: 6px; width: 100%;">
          <select class="friend-status-select" style="background: #090a10; border: 1px solid var(--border-color); color: var(--text-primary); border-radius: 6px; padding: 4px 6px; font-size: 11px; font-weight: 600; cursor: pointer; outline: none; min-width: 90px;">
            <option value="free" ${friend.statusType === 'free' ? 'selected' : ''}>🟢 Free</option>
            <option value="away" ${friend.statusType === 'away' ? 'selected' : ''}>🟡 Away</option>
            <option value="busy" ${friend.statusType === 'busy' ? 'selected' : ''}>🔴 Busy</option>
          </select>
          <input type="text" class="friend-status-input" value="${friend.status || ''}" placeholder="Set status description..." style="background: #090a10; border: 1px solid var(--border-color); color: var(--text-secondary); border-radius: 6px; padding: 4px 8px; font-size: 11px; flex-grow: 1; outline: none; transition: border-color 0.2s;">
        </div>
      </div>
    `;
    
    const statusSelect = div.querySelector('.friend-status-select');
    const statusInput = div.querySelector('.friend-status-input');
    const statusDotIndicator = div.querySelector('.status-dot-indicator');
    
    statusSelect.addEventListener('change', (e) => {
      const newStatusType = e.target.value;
      const oldStatusType = friend.statusType;
      friend.statusType = newStatusType;
      
      const newDotColor = newStatusType === 'free' ? 'var(--color-free)' : (newStatusType === 'away' ? 'var(--color-away)' : 'var(--color-busy)');
      statusDotIndicator.style.backgroundColor = newDotColor;
      
      if (newStatusType === 'busy') {
        if (!state.events.some(ev => ev.id === `${friend.id}-sim-busy`)) {
          state.events.push({
            id: `${friend.id}-sim-busy`,
            title: 'Simulated Busy Slot 🛑',
            eventDate: getDateKeyForWeekDay(state.currentWeekStart, 2),
            dayIndex: 2,
            startTime: '13:00',
            endTime: '17:00',
            owner: friend.id,
            category: 'study',
            notes: 'Auto-generated via simulation status change.'
          });
        }
        addNotification(`${friend.name} is Busy`, `@${friend.username} set status to Busy (Wednesday afternoon occupied)`, 'warning');
      } else {
        state.events = state.events.filter(ev => ev.id !== `${friend.id}-sim-busy`);
        
        const statusLabel = newStatusType === 'free' ? 'Available' : 'Away';
        const notifType = newStatusType === 'free' ? 'success' : 'away';
        
        if (oldStatusType !== newStatusType) {
          addNotification(`${friend.name} is ${statusLabel}`, `@${friend.username} set status to ${statusLabel}`, notifType);
        }
      }
      
      renderCalendar();
      updateSmartSuggestions();
      renderFriendsSidebar();
    });
    
    const saveStatusText = () => {
      const oldStatus = friend.status;
      const newStatusText = statusInput.value.trim() || 'Available';
      if (oldStatus !== newStatusText) {
        friend.status = newStatusText;
        addNotification(`${friend.name} status updated`, `@${friend.username} changed status to "${newStatusText}"`, 'info');
        renderFriendsSidebar();
      }
    };
    
    statusInput.addEventListener('blur', saveStatusText);
    statusInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        saveStatusText();
        statusInput.blur();
      }
    });
    
    div.querySelector('.remove-friend-btn').addEventListener('click', () => {
      if (confirm(`Remove ${friend.name} (@${friend.username}) from your friends list?`)) {
        removeFriend(friend.id);
      }
    });
    
    directoryContainer.appendChild(div);
  });
  
  reloadIcons();
}

// Remove Friend (Supabase-backed)
async function removeFriend(friendId) {
  const friendName = state.friends[friendId]?.name || 'Unknown';
  
  const { error } = await arctimeRemoveFriend(state.userId, friendId);
  if (error) {
    console.error('Failed to remove friend from Supabase:', error);
    showToast('Failed to remove friend: ' + error.message, 'info');
    return;
  }
  
  delete state.friends[friendId];
  state.friendsData = state.friendsData.filter((friend) => friend.id !== friendId);
  delete state.chatPreviews[friendId];
  if (state.activeChatFriendId === friendId) closeChatConversation();
  state.selectedFriends = state.selectedFriends.filter(id => id !== friendId);
  state.events = state.events.filter(e => e.owner !== friendId);
  
  renderFriendsSidebar();
  renderActiveAttendeeChips();
  renderCalendar();
  updateSmartSuggestions();
  renderFriendsHub();
  renderChatFriends();
  
  addNotification('Friend Removed', `Removed ${friendName} from friends list`, 'info');
}

// Render Incoming and Sent lists
function renderPendingRequests() {
  incomingRequestsContainer.innerHTML = '';
  sentRequestsContainer.innerHTML = '';
  
  // Render Incoming requests
  if (state.incomingRequests.length === 0) {
    incomingRequestsContainer.innerHTML = `
      <div style="font-size: 11px; color: var(--text-muted); padding: 10px; text-align: center; border: 1px dashed var(--border-light); border-radius: 8px;">
        No pending incoming invites
      </div>
    `;
  } else {
    state.incomingRequests.forEach((req, idx) => {
      const div = document.createElement('div');
      div.style.display = 'flex';
      div.style.alignItems = 'center';
      div.style.justifyContent = 'space-between';
      div.style.padding = '10px';
      div.style.background = 'rgba(255,255,255,0.02)';
      div.style.border = '1px solid var(--border-light)';
      div.style.borderRadius = '10px';
      
      div.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span style="font-size: 13px; font-weight: 600; color: var(--text-primary);">${req.name}</span>
          <span style="font-size: 11px; color: var(--text-muted);">@${req.sender_username}</span>
        </div>
        <div style="display: flex; gap: 6px;">
          <button class="accept-btn" style="background: var(--color-free); border: none; color: #0b0f19; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer; transition: opacity 0.2s;">Accept</button>
          <button class="decline-btn" style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.25); color: #ef4444; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer; transition: opacity 0.2s;">Decline</button>
        </div>
      `;
      
      div.querySelector('.accept-btn').addEventListener('click', () => acceptRequest(idx));
      div.querySelector('.decline-btn').addEventListener('click', () => declineRequest(idx));
      
      incomingRequestsContainer.appendChild(div);
    });
  }
  
  // Render Sent requests
  if (state.sentRequests.length === 0) {
    sentRequestsContainer.innerHTML = `
      <div style="font-size: 11px; color: var(--text-muted); padding: 10px; text-align: center; border: 1px dashed var(--border-light); border-radius: 8px;">
        No sent requests pending
      </div>
    `;
  } else {
    state.sentRequests.forEach((req, idx) => {
      const div = document.createElement('div');
      div.style.display = 'flex';
      div.style.alignItems = 'center';
      div.style.justifyContent = 'space-between';
      div.style.padding = '10px';
      div.style.background = 'rgba(255,255,255,0.02)';
      div.style.border = '1px solid var(--border-light)';
      div.style.borderRadius = '10px';
      
      div.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 2px;">
          <span style="font-size: 13px; font-weight: 600; color: var(--text-primary);">${req.name}</span>
          <span style="font-size: 11px; color: var(--text-muted);">@${req.receiver_username}</span>
        </div>
        <button class="cancel-sent-btn" style="background: rgba(255,255,255,0.04); border: 1px solid var(--border-color); color: var(--text-secondary); font-size: 11px; padding: 4px 8px; border-radius: 6px; cursor: pointer; transition: all 0.2s;">Cancel</button>
      `;
      
      div.querySelector('.cancel-sent-btn').addEventListener('click', () => cancelSentRequest(idx));
      
      sentRequestsContainer.appendChild(div);
    });
  }
}

// Accept Request Handler (Supabase-backed)
async function acceptRequest(idx) {
  const req = state.incomingRequests[idx];
  const { error } = await arctimeAcceptFriendRequest(req.id);
  if (error) {
    showToast('Failed to accept request: ' + error.message, 'info');
    return;
  }
  
  state.incomingRequests.splice(idx, 1);
  
  // Reload friends from Supabase
  const { data: friends } = await arctimeGetFriends(state.userId);
  state.friendsData = friends || [];
  state.friends = {};
  state.friendsData.forEach(f => {
    state.friends[f.id] = {
      id: f.id,
      name: f.display_name || f.username,
      username: f.username,
      avatar: normalizeAvatarUrl(f.avatar_url),
      color: '#8B5CF6',
      status: 'Available',
      statusType: 'free'
    };
  });
  
  // Reload events to include new friend's calendar
  const { data: events } = await arctimeGetEvents(0, 6);
  if (events) state.events = events.map(mapDbEventToAppEvent);
  
  renderFriendsSidebar();
  renderActiveAttendeeChips();
  renderCalendar();
  updateSmartSuggestions();
  renderFriendsHub();
  renderChatFriends();
  
  addNotification('Friend Connected', `Accepted friend request!`, 'success');
}

// Decline Request (Supabase-backed)
async function declineRequest(idx) {
  const req = state.incomingRequests[idx];
  const { error } = await arctimeDeclineFriendRequest(req.id);
  if (error) {
    console.error('Failed to decline request in Supabase:', error);
    showToast('Failed to decline request: ' + error.message, 'info');
    return;
  }
  state.incomingRequests.splice(idx, 1);
  renderFriendsHub();
  addNotification('Request Declined', `Declined friend request`, 'info');
}

// Cancel Sent Request (Supabase-backed)
async function cancelSentRequest(idx) {
  const req = state.sentRequests[idx];
  const { error } = await arctimeCancelFriendRequest(req.id);
  if (error) {
    console.error('Failed to cancel request in Supabase:', error);
    showToast('Failed to cancel request: ' + error.message, 'info');
    return;
  }
  state.sentRequests.splice(idx, 1);
  renderFriendsHub();
  addNotification('Request Cancelled', `Cancelled friend request to @${req.receiver_username || 'user'}`, 'info');
}

// Add Friend Form Submission (Supabase-backed)
sendRequestForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const usernameInput = requestFriendUsername.value.trim().toLowerCase().replace(/^@/, '');
  
  // Validate you're not adding yourself
  if (usernameInput === state.usernameHandle) {
    usernameWarningText.textContent = "You cannot add yourself as a friend!";
    usernameWarning.style.display = 'flex';
    return;
  }
  
  // Look up user by username
  const { data: targetProfile } = await arctimeGetProfileByUsername(usernameInput);
  if (!targetProfile) {
    usernameWarningText.textContent = `User "@${usernameInput}" not found. Check the username and try again.`;
    usernameWarning.style.display = 'flex';
    return;
  }
  
  // Check not already friends
  if (state.friends[targetProfile.id]) {
    usernameWarningText.textContent = `@${usernameInput} is already your friend!`;
    usernameWarning.style.display = 'flex';
    return;
  }
  
  // Check for existing pending request
  if (state.sentRequests.some(r => r.receiver_id === targetProfile.id)) {
    usernameWarningText.textContent = `Friend request already sent to @${usernameInput}.`;
    usernameWarning.style.display = 'flex';
    return;
  }
  if (state.incomingRequests.some(r => r.sender_id === targetProfile.id)) {
    usernameWarningText.textContent = `@${usernameInput} already sent you a request. Accept it below!`;
    usernameWarning.style.display = 'flex';
    return;
  }
  
  usernameWarning.style.display = 'none';
  
  // Send the request
  const { error } = await arctimeSendFriendRequest(state.userId, targetProfile.id);
  if (error) {
    usernameWarningText.textContent = 'Failed to send request: ' + error.message;
    usernameWarning.style.display = 'flex';
    return;
  }
  
  // Add to local sent list
  state.sentRequests.push({
    id: 'pending-' + Date.now(),
    sender_id: state.userId,
    receiver_id: targetProfile.id,
    status: 'pending',
    receiver_username: targetProfile.username,
    name: targetProfile.display_name
  });
  
  renderFriendsHub();
  sendRequestForm.reset();
  addNotification('Request Sent', `Sent friend request to @${usernameInput}!`, 'success');
});

// Real-time username input validation warning triggers (Add Friend Form)
requestFriendUsername.addEventListener('input', async () => {
  const val = requestFriendUsername.value.trim().toLowerCase().replace(/^@/, '');
  if (!val) {
    usernameWarning.style.display = 'none';
    return;
  }
  
  let errorMsg = '';
  if (val === state.usernameHandle) {
    errorMsg = "You cannot add yourself as a friend!";
  } else if (Object.values(state.friends).some(f => f.username === val)) {
    errorMsg = `Username @${val} is already a connected friend. Please change username!`;
  } else if (state.sentRequests.some(r => r.receiver_username === val)) {
    errorMsg = `Friend request already sent to @${val}.`;
  } else if (state.incomingRequests.some(r => r.sender_username === val)) {
    errorMsg = `@${val} already sent you a request. Accept it below!`;
  } else {
    // Check if the user exists in Supabase
    const { data: profile } = await arctimeGetProfileByUsername(val);
    if (!profile) {
      errorMsg = `Username "@${val}" not found on the platform.`;
    }
  }
  
  if (errorMsg) {
    usernameWarningText.textContent = errorMsg;
    usernameWarning.style.display = 'flex';
  } else {
    usernameWarning.style.display = 'none';
  }
});

// Real-time username input validation warning triggers (Settings Edit User Handle)
settingsUserUsername.addEventListener('input', () => {
  const val = settingsUserUsername.value.trim().toLowerCase().replace(/^@/, '');
  if (!val) {
    settingsUsernameWarning.style.display = 'none';
    return;
  }
  
  let errorMsg = '';
  if (Object.values(state.friends).some(f => f.username === val)) {
    errorMsg = `Username handle @${val} is taken by a friend. Please choose a unique handle!`;
  }
  
  if (errorMsg) {
    settingsUsernameWarning.querySelector('span').textContent = errorMsg;
    settingsUsernameWarning.style.display = 'flex';
  } else {
    settingsUsernameWarning.style.display = 'none';
  }
});

// -------------------------------------------------------------
// 9. NOTIFICATION CENTER MECHANICS
// -------------------------------------------------------------

// DOM Cache for notifications
const openNotificationsBtn = document.getElementById('openNotificationsBtn');
const closeNotificationsBtn = document.getElementById('closeNotificationsBtn');
const notificationsDrawer = document.getElementById('notificationsDrawer');
const notificationsDrawerBackdrop = document.getElementById('notificationsDrawerBackdrop');
const notificationsBadge = document.getElementById('notificationsBadge');
const notificationsContainer = document.getElementById('notificationsContainer');
const clearNotificationsBtn = document.getElementById('clearNotificationsBtn');

// Add a new notification
function addNotification(title, message, type = 'info') {
  const newNotif = {
    id: Date.now() + Math.random().toString(36).substr(2, 5),
    title,
    message,
    type, // 'success', 'warning', 'away', 'info'
    timestamp: new Date().toISOString()
  };
  state.notifications.unshift(newNotif);
  state.unreadCount++;
  saveNotificationsToStorage();
  renderNotificationsList();
  updateNotificationsBadge();
  
  // Show visual toast feedback
  const toastType = type === 'success' ? 'success' : 'info';
  showToast(`${title}: ${message}`, toastType);
}

// Persist notifications array to storage
function saveNotificationsToStorage() {
  localStorage.setItem('arctime_notifications', JSON.stringify(state.notifications));
  localStorage.setItem('arctime_unread_count', state.unreadCount.toString());
}

// Render the list of notifications inside the drawer
function renderNotificationsList() {
  notificationsContainer.innerHTML = '';
  
  if (state.notifications.length === 0) {
    notificationsContainer.innerHTML = `
      <div style="font-size: 12px; color: var(--text-muted); text-align: center; padding: 24px; border: 1px dashed var(--border-color); border-radius: 12px;">
        No notifications yet.
      </div>
    `;
    return;
  }
  
  state.notifications.forEach(notif => {
    const card = document.createElement('div');
    card.className = `notification-card ${notif.type}`;
    
    const date = new Date(notif.timestamp);
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    card.innerHTML = `
      <span class="notification-card-title">${notif.title}</span>
      <span class="notification-card-msg">${notif.message}</span>
      <span class="notification-card-time">${timeStr}</span>
    `;
    
    notificationsContainer.appendChild(card);
  });
}

// Update the badge display count on navbar bell button
function updateNotificationsBadge() {
  if (state.unreadCount === 0) {
    notificationsBadge.style.display = 'none';
  } else {
    notificationsBadge.style.display = 'flex';
    notificationsBadge.textContent = state.unreadCount;
  }
}

// Open/Close Notifications drawer
function toggleNotificationsDrawer(open) {
  if (open) {
    notificationsDrawer.classList.add('open');
    notificationsDrawerBackdrop.classList.add('open');
    // Mark all notifications as read upon opening
    state.unreadCount = 0;
    saveNotificationsToStorage();
    updateNotificationsBadge();
    renderNotificationsList();
  } else {
    notificationsDrawer.classList.remove('open');
    notificationsDrawerBackdrop.classList.remove('open');
  }
}

// Event Bindings
if (openNotificationsBtn) {
  openNotificationsBtn.addEventListener('click', () => toggleNotificationsDrawer(true));
}
if (closeNotificationsBtn) {
  closeNotificationsBtn.addEventListener('click', () => toggleNotificationsDrawer(false));
}
if (notificationsDrawerBackdrop) {
  notificationsDrawerBackdrop.addEventListener('click', () => toggleNotificationsDrawer(false));
}
if (clearNotificationsBtn) {
  clearNotificationsBtn.addEventListener('click', () => {
    state.notifications = [];
    state.unreadCount = 0;
    saveNotificationsToStorage();
    renderNotificationsList();
    updateNotificationsBadge();
    showToast('All notifications cleared', 'info');
  });
}

// Dynamic visibility of invited friends group based on event type radio selection
document.querySelectorAll('input[name="eventType"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    const invitedFriendsGroup = document.getElementById('invitedFriendsGroup');
    const submitBookingBtn = document.getElementById('submitBookingBtn');
    if (invitedFriendsGroup && submitBookingBtn) {
      if (e.target.value === 'personal') {
        invitedFriendsGroup.style.display = 'none';
        submitBookingBtn.textContent = 'Block Personal Time';
      } else {
        invitedFriendsGroup.style.display = 'block';
        submitBookingBtn.textContent = 'Create Shared Event';
      }
    }
    const editingEv = state.editingEventId ? state.events.find(ev => ev.id === state.editingEventId) : null;
    renderBookingPeriodsSection(e.target.value, editingEv?.periods || []);
  });
});

// Sidebar button to open Personal Booking modal directly
const openPersonalBookingBtn = document.getElementById('openPersonalBookingBtn');
if (openPersonalBookingBtn) {
  openPersonalBookingBtn.addEventListener('click', () => {
    const nowDisplay = getNowInTimezone(state.timezone);
    const startMin = Math.min(nowDisplay.minutes, 1425);
    const endMin = Math.min(1440, startMin + 60);
    const startTimeStr = minutesToTimeStr(startMin);
    const endTimeStr = minutesToTimeStr(endMin);
    
    openBookingModal(nowDisplay.dayIndex, startTimeStr, endTimeStr, null, nowDisplay.dateKey);
  });
}

// Clear Clipboard button control
const clearClipboardBtn = document.getElementById('clearClipboardBtn');
if (clearClipboardBtn) {
  clearClipboardBtn.addEventListener('click', () => {
    state.copiedEvent = null;
    localStorage.removeItem('arctime_copied_event');
    updateClipboardBanner();
    showToast('Clipboard cleared.', 'info');
  });
}

// Close action modals when buttons are clicked
const closeEventActionModalBtn = document.getElementById('closeEventActionModalBtn');
const eventActionCloseBtn = document.getElementById('eventActionCloseBtn');
if (closeEventActionModalBtn) closeEventActionModalBtn.addEventListener('click', closeEventActionModal);
if (eventActionCloseBtn) eventActionCloseBtn.addEventListener('click', closeEventActionModal);

const closePasteActionModalBtn = document.getElementById('closePasteActionModalBtn');
const pasteActionCancelBtn = document.getElementById('pasteActionCancelBtn');
if (closePasteActionModalBtn) closePasteActionModalBtn.addEventListener('click', closePasteActionModal);
if (pasteActionCancelBtn) pasteActionCancelBtn.addEventListener('click', closePasteActionModal);

// Close modals when clicking outside (on backdrop)
if (eventActionModal) {
  eventActionModal.addEventListener('click', (e) => {
    if (e.target === eventActionModal) closeEventActionModal();
  });
}
if (pasteActionModal) {
  pasteActionModal.addEventListener('click', (e) => {
    if (e.target === pasteActionModal) closePasteActionModal();
  });
}

// -------------------------------------------------------------
// MOBILE PORTRAIT ADAPTATION INTEGRATION
// -------------------------------------------------------------

function updateMobileFabVisibility() {
  const mobileFabBtn = document.getElementById('mobileFabBtn');
  if (!mobileFabBtn) return;
  
  if (document.body.classList.contains('is-mobile') && mobilePresenter && mobilePresenter.state.activeTab === 'calendar') {
    mobileFabBtn.style.display = 'flex';
  } else {
    mobileFabBtn.style.display = 'none';
  }
}

let mobileAdaptationInitialized = false;

function setupMobileAdaptation() {
  if (!mobilePresenter) {
    mobilePresenter = new MobilePresenter();
  }

  if (mobileAdaptationInitialized) {
    mobilePresenter.handleResize();
    updateMobileActiveDay();
    updateMobileFabVisibility();
    return;
  }
  mobileAdaptationInitialized = true;

  const syncChatInputViewport = () => {
    const shouldResizeChat = document.body.classList.contains('is-mobile')
      && document.activeElement === chatMessageInput;
    const visualViewport = window.visualViewport;

    document.body.classList.toggle('chat-input-focused', shouldResizeChat);
    if (shouldResizeChat) {
      chatsWrapper.style.setProperty(
        '--chat-viewport-height',
        `${visualViewport?.height ?? window.innerHeight}px`
      );
      chatsWrapper.style.setProperty(
        '--chat-viewport-top',
        `${visualViewport?.offsetTop ?? 0}px`
      );
    } else {
      chatsWrapper.style.removeProperty('--chat-viewport-height');
      chatsWrapper.style.removeProperty('--chat-viewport-top');
    }
  };

  chatMessageInput.addEventListener('focus', syncChatInputViewport);
  chatMessageInput.addEventListener('blur', syncChatInputViewport);
  window.visualViewport?.addEventListener('resize', syncChatInputViewport);
  window.visualViewport?.addEventListener('scroll', syncChatInputViewport);
  
  // Handle resize events
  window.addEventListener('resize', () => {
    mobilePresenter.handleResize();
    syncChatInputViewport();
    updateMobileActiveDay();
    updateMobileFabVisibility();
  });
  
  // Initial run (must activate the current mobile day column and scroll to its plan immediately)
  mobilePresenter.handleResize();
  updateMobileActiveDay({ scrollToEvents: true });
  updateMobileFabVisibility();
  
  // Bind click listener for mobile Floating Action Button
  const mobileFabBtn = document.getElementById('mobileFabBtn');
  if (mobileFabBtn) {
    mobileFabBtn.addEventListener('click', () => {
      const nowDisplay = getNowInTimezone(state.timezone);
      // Use the active day index from mobile state
      const dayOfWeek = mobilePresenter.state.activeDayIndex;
      const startMin = Math.min(nowDisplay.minutes, 1425);
      const endMin = Math.min(1440, startMin + 60);
      const startTimeStr = minutesToTimeStr(startMin);
      const endTimeStr = minutesToTimeStr(endMin);
      
      openBookingModal(dayOfWeek, startTimeStr, endTimeStr);
    });
  }
  
  // Bind click listeners on mobile tab buttons
  document.querySelectorAll('.mobile-nav-bar .mobile-nav-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const tabName = btn.dataset.tab;
      
      // Update UI classes on bottom buttons
      document.querySelectorAll('.mobile-nav-bar .mobile-nav-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      // Toggle views
      if (tabName === 'calendar') {
        toggleViewMode('calendar');
        refreshEventsFromSupabase();
      } else if (tabName === 'friends') {
        toggleViewMode('friends-hub');
      } else if (tabName === 'chats') {
        toggleViewMode('chats');
      } else if (tabName === 'premium') {
        toggleViewMode('premium');
      } else if (tabName === 'settings') {
        openSettings();
      }
      
      // Always run switchTab in the presenter to update containers correctly and hide inactive ones
      mobilePresenter.switchTab(tabName);
      updateMobileFabVisibility();
    });
  });
  
  // Bind swipe gestures on calendar day columns wrapper
  const swipeDetector = new SwipeGestureDetector();
  const swipeTarget = document.getElementById('daysColumnsWrapper');
  if (swipeTarget) {
    swipeTarget.addEventListener('touchstart', (e) => {
      if (!document.body.classList.contains('is-mobile')) return;
      const touch = e.touches[0];
      swipeDetector.start(touch.clientX, touch.clientY);
    }, { passive: true });
    
    swipeTarget.addEventListener('touchend', (e) => {
      if (!document.body.classList.contains('is-mobile')) return;
      const touch = e.changedTouches[0];
      const action = swipeDetector.end(touch.clientX, touch.clientY);
      
      if (action === 'next') {
        mobilePresenter.state.changeActiveDay(1);
        updateMobileActiveDay({ scrollToEvents: true });
      } else if (action === 'prev') {
        mobilePresenter.state.changeActiveDay(-1);
        updateMobileActiveDay({ scrollToEvents: true });
      }
    }, { passive: true });
  }
}

function renderMobileDayPlanBar(activeIndex, dayEvents) {
  const dateEl = document.getElementById('mobileDayPlanDate');
  const countEl = document.getElementById('mobileDayPlanCount');
  const chipsEl = document.getElementById('mobileDayPlanChips');
  if (!dateEl || !countEl || !chipsEl) return;

  const activeDate = getDateOfIndex(activeIndex);
  const formattedDate = activeDate.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric'
  });
  dateEl.textContent = formattedDate;

  if (dayEvents.length === 0) {
    countEl.textContent = 'Free all day';
    countEl.classList.remove('has-plans');
    chipsEl.innerHTML = '';
    return;
  }

  countEl.textContent = dayEvents.length === 1 ? '1 plan' : `${dayEvents.length} plans`;
  countEl.classList.add('has-plans');
  chipsEl.innerHTML = '';

  dayEvents.forEach(event => {
    const startMin = timeToMinutes(event.displayStartTime);
    const endMin = timeToMinutes(event.displayEndTime);
    const timeLabel = `${minutesToTwelveHourStr(startMin)} - ${minutesToTwelveHourStr(endMin)}`;

    let chipTitle = event.title || 'Busy';
    let ownerName = state.username ? state.username.split(' ')[0] : 'You';
    let borderColor = '#3b82f6';
    if (event.owner === 'shared') {
      ownerName = 'Shared';
      borderColor = '#22d3ee';
    } else if (event.owner !== 'user') {
      const friend = state.friends[event.owner];
      ownerName = friend ? friend.name.split(' ')[0] : 'Friend';
      borderColor = friend ? friend.color : '#64748b';
    }

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'mobile-day-plan-chip';
    chip.style.borderLeftColor = borderColor;

    const titleSpan = document.createElement('span');
    titleSpan.textContent = chipTitle;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'mobile-day-plan-chip-time';
    timeSpan.textContent = timeLabel;

    chip.appendChild(titleSpan);
    chip.appendChild(timeSpan);

    chip.addEventListener('click', () => {
      const scrollContainer = document.querySelector('.calendar-grid-body-scroll');
      if (scrollContainer) {
        scrollContainer.scrollTop = Math.max(0, startMin - 45);
      }
      openEventActionModal(event, ownerName, chipTitle, DAY_NAMES[activeIndex], startMin, endMin);
    });

    chipsEl.appendChild(chip);
  });
}

function updateMobileActiveDay(options = {}) {
  if (!mobilePresenter || !document.body.classList.contains('is-mobile')) return;
  
  const activeIndex = mobilePresenter.state.activeDayIndex;
  
  // Toggle columns classes
  const columns = document.querySelectorAll('.day-column');
  columns.forEach((col, idx) => {
    if (idx === activeIndex) {
      col.classList.add('active-mobile-day');
    } else {
      col.classList.remove('active-mobile-day');
    }
  });
  
  // Toggle day header active indicator classes
  const headers = document.querySelectorAll('.day-header');
  headers.forEach((hdr, idx) => {
    if (idx === activeIndex) {
      hdr.classList.add('active-mobile-header');
    } else {
      hdr.classList.remove('active-mobile-header');
    }
  });

  // Update active day plan summary bar & scroll timeline straight to the day's events
  const activeDateKey = getDateKeyForWeekDay(state.currentWeekStart, activeIndex);
  const activeDayEvents = getVisibleEventsForDateKey(activeDateKey);
  renderMobileDayPlanBar(activeIndex, activeDayEvents);

  if (options.scrollToEvents) {
    const scrollContainer = document.querySelector('.calendar-grid-body-scroll');
    if (scrollContainer) {
      if (activeDayEvents.length > 0) {
        const firstStartMin = timeToMinutes(activeDayEvents[0].displayStartTime);
        scrollContainer.scrollTop = Math.max(0, firstStartMin - 45);
      } else {
        scrollContainer.scrollTop = 450; // 7:30 AM default instead of midnight
      }
    }
  }
}

// Make globally accessible
window.updateMobileActiveDay = updateMobileActiveDay;

// Start Application
init();
