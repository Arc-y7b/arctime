# ArcTime — Sync Calendars, Make Memories Together

**ArcTime** is a premium timezone-aware calendar overlay web application designed to help friends coordinate and sync schedules, visualize availability overlap, and plan group hangouts. 

Originally built as a pure client-side application using local storage, ArcTime has been upgraded to a fully integrated serverless architecture powered by **Supabase** for secure authentication, database persistence, realtime updates, and social connections.

👉 **[Live Demo](https://arc-y7b.github.io/arctime/)**

---

## Architecture & Tech Stack

ArcTime runs on a lightweight, high-performance tech stack:

* **Frontend**: Vanilla HTML5, CSS3 (CSS Grid, Custom variables, Glassmorphism, animations), and modular JavaScript (ES Modules).
* **Database & Auth**: Supabase (PostgreSQL, GoTrue, PostgREST).
* **Realtime**: Supabase Realtime Channels (PostgreSQL changes listener) for instant scheduling updates.
* **Icons**: Lucide Icons CDN.

```
┌──────────────────────────────────────────────────────────────────┐
│                           index.html                             │
│         (Weekly Calendar Grid, Modals, Auth Forms, UI)           │
├───────────────────────┬──────────────────────┬───────────────────┤
│       style.css       │     supabase.js      │     mobile.js     │
│  (Glassmorphic styles,│ (Supabase SDK Client,│(Viewport Boundary,│
│   variables, theme)   │  auth API & data)    │ mobile presenters)│
├───────────────────────┴──────────────────────┴───────────────────┤
│                             app.js                               │
│     (UI rendering, Timezone engine, Scheduler, Event handlers)    │
└──────────────────────────────────────────────────────────────────┘
```

---

## Database Schema & Security (RLS)

ArcTime uses PostgreSQL database tables with strict Row-Level Security (RLS) policies to protect user privacy. The schema is defined in [migration.sql](file:///home/aarav/Projects/arctime/migration.sql):

### 1. Database Tables
* **`profiles`**: Stores user display names, usernames, avatars, and timezones. Kept in sync with `auth.users` via triggers.
* **`events`**: Calendar blocks. Can be `personal` (busy slots) or `group` (shared events).
* **`friend_requests`**: Tracks invitation status (`pending`, `accepted`, `declined`) between users.
* **`friendships`**: Stores accepted social connections (always ordered as `user_id_1 < user_id_2` to avoid duplicate rows).
* **`messages`**: Stores direct messages between friends, protected so only accepted conversation participants can read or send them.
* **`event_attendees`**: Maps users to group events.

### 2. Row-Level Security (RLS) Policies
* **Profiles**: Anyone can query profiles to search for friends, but users can only modify their own profile.
* **Events**: Users can only see events belonging to themselves or their accepted friends. Writing, updating, and deleting events is restricted solely to the owner.
* **Friendships & Requests**: Users can only view or manage relationships where they are either the sender or receiver.
* **Messages**: Only the sender and recipient can read messages, and only while they are accepted friends. Users can insert messages as themselves; messages cannot be updated or deleted by the client.

Run [chat-migration.sql](./chat-migration.sql) in the Supabase SQL Editor after [migration.sql](./migration.sql) to create the messages table, access policies, and realtime publication entry.

---

## Key Features

### 1. Weekly Grid & Timezones
* Dynamic weekly schedule supporting BST (GMT+1) and GMT.
* Real-time in-place conversion when toggling between timezones.
* Today header with highlight glow.

### 2. Authentication & Profile Customization
* Secure login, registration, and logout via Supabase.
* Custom user profiles with avatars (includes an interactive circular crop tool) and display names.
* Customizable wallpaper with sliders for opacity and blur.

### 3. Social Sync & Real-time Sharing
* **Friends Sidebar**: Search for friends, send requests, and manage status (Free / Away / Busy).
* **Toggle Overlays**: Turn on/off friends' calendars to view their schedules overlaid on your own calendar grid in real-time.
* **Smart Slot Finder**: Uses interval-arithmetic algorithms to automatically identify overlapping free blocks of time across all selected friends.
* **Real-time Synchronization**: Direct connection to Postgres changes triggers UI refreshes the instant a friend adds, edits, or deletes a busy slot.

### 4. Advanced Event Scheduling
* Click empty slots to trigger the Booking Form.
* Copy & Paste events across days with a floating bottom clipboard banner.
* Edit existing event details or delete them through custom UI modals.

### 5. Mobile Portrait Optimization (< 768px)
* **Single-Day Timeline Carousel**: Displays one active day at a time in portrait viewports to optimize space.
* **Swipe Gesture Navigation**: Smooth horizontal swipe gestures on the calendar columns switch the selected day forward/backward.
* **Responsive Bottom Tab Bar**: Replaces desktop sidebars/headers with active view switching: **Calendar**, **Friends**, **Chats**, **Suggestions**, and **Settings**.
* **Chats**: Send and receive saved direct messages with accepted friends. Conversation history is paginated, and new messages appear in real time.
* **Transitioning Bottom Sheets**: Desktop settings drawers and booking modals transform into touch-friendly slide-up bottom sheets.
* **Auto-Saving Settings**: Saving or canceling settings automatically redirects the user back to the Calendar view.
* **Cache-Busting Integration**: Version-query parameters protect users from stale application assets.

---

## Setup & Local Development

### 1. Environment Configuration
Create a `.env` file in the root of the project to store your environment keys (never committed to version control):

```env
GITHUB_PAT=your_github_token_here
SUPABASE_PUBLISHABLE_KEY=your_supabase_anon_key
SUPABASE_SECRET_KEY=your_supabase_service_role_key
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-id>.supabase.co
```

In [supabase.js](file:///home/aarav/Projects/arctime/supabase.js), initialize the client with your Supabase URL and Anon Key:

```javascript
const SUPABASE_URL = 'https://<your-project-id>.supabase.co';
const SUPABASE_ANON_KEY = '<your-anon-key>';
```

### 2. Database Setup
Run `migration.sql` once in the Supabase SQL Editor, followed by `chat-migration.sql` for direct messaging, and `premium-migration.sql` for ArcTime Premium (£5/month subscriptions, Premium-only group chats, and blocked-time period schedules). All three migrations are safe to rerun.

### 3. Local Server
Run a local web server from the project directory:

```bash
# Using Python
python3 -m http.server 8000

# Or using Node.js/npm
npx serve .
```

Open `http://localhost:8000` in your web browser.

### 4. Running Unit Tests
ArcTime includes unit tests covering auth, calendar dates, chat, mobile presentation, shared events, and Premium rules using Node's native test runner:

```bash
node --test test/*.test.js
```

---

## Troubleshooting CORS / Network Errors
If you run into `NetworkError` or `Cross-Origin Request Blocked` when calling Supabase endpoints, check the following:
1. **Host URL Typo**: Verify that `SUPABASE_URL` in [supabase.js](file:///home/aarav/Projects/arctime/supabase.js) ends with `.supabase.co` (not `.sb.co`).
2. **CORS Settings**: In the Supabase Dashboard, navigate to **Settings -> API** and verify that Allowed Web Origins includes your local addresses (`http://localhost:8000`, `http://127.0.0.1:8000`).

---

## Appendix: Feature Catalog & User Guide

Here is a breakdown of all frontend features in ArcTime, how they behave, and how they map to your Supabase datastore:

### 1. User Authentication & Session Persistence
* **What it does**: Users register with email, password, username, and display name, and sign in. JWT tokens are automatically cached in `localStorage` by Supabase so sessions persist across refreshes.
* **Database Mapping**: Auth credentials live in the protected `auth.users` table. The trigger function `on_auth_user_created` automatically populates the `public.profiles` table with matching user IDs and metadata.

### 2. Month View Toggle (Status: Complete)
* **What it does**: Allows users to switch between the standard Weekly grid and a full monthly calendar grid. 
* **Database Mapping**: Renders events on the days corresponding to the active week in the monthly grid. Clicking any day cell in the active week lets the user book a slot at that date. Clicking a day cell outside the active week switches the calendar's active week to that week. Timezone offsets and privacy overlays are correctly applied to event display pills.

### 3. Availability status switcher ("Free / Busy")
* **What it does**: A quick toggle in the sidebar to simulate or display your instant availability.
  * **Selecting Busy**: Toggles `state.userAvailability` to `'busy'` and inserts a temporary, local-only calendar block (`u-busy-temp` titled *"User Blocked Time"* on Monday from 11:00 to 13:00) onto your weekly view. This allows you to quickly preview overlays and smart suggestions without writing to the database.
  * **Selecting Free**: Resets status to `'free'` and clears the temporary block.
* **Database Mapping**: Local-only client state. It does not write to the `events` table in Supabase. To create a permanent busy block, use the **Block Busy Slot** button.

### 4. Week Switcher & Timezone Converter
* **What it does**: Navigate weeks with arrows, reset with "Today". Toggle timezones between BST (GMT+1) and GMT.
* **Database Mapping**: All calendar event start and end times are normalized and saved to the Supabase `events` table in **GMT**. Toggling the timezone switches display times in-place on the fly, ensuring cross-timezone groups stay perfectly synchronized.

### 5. Quick Block ("Block Busy Slot") & Custom Booking Form
* **What it does**: Clicking "Block Busy Slot" or clicking any empty cell on the grid opens the Booking Modal. Users can create personal events (busy blocks) or group activities (inviting attendees).
* **Database Mapping**: Writing or updating events posts directly to the `events` table. If the event type is set to `group` and attendees are selected, rows are added to the `event_attendees` table. RLS policies ensure you can only edit or delete events that you own.

### 6. Social Overlay (Friends Hub)
* **What it does**: Search for users by username, send friend requests, and accept/decline incoming requests. Toggling friend checkboxes in the sidebar overlays their calendars on your weekly grid.
* **Database Mapping**: Managed via `friend_requests` and `friendships` tables. Enabling a friend's overlay triggers a SELECT query on the `events` table (which is allowed by RLS because they are in your `friendships` table).

### 7. Copy & Paste Slots
* **What it does**: Clicking a card lets you "Copy" it. A floating clipboard banner appears at the bottom of the screen. Clicking another day or time on the grid lets you "Paste" the slot.
* **Database Mapping**: The copied event metadata is stored in `localStorage` (`arctime_copied_event`). Pasting calculates the new time-offset in GMT and inserts a new event row into the `events` table.

### 8. Smart Slot Finder
* **What it does**: Select a duration (e.g., 1 hour) and click **Find Common Slots**. An interval-arithmetic scheduler computes all hours of the week where all checked friends and the host are free.
* **Database Mapping**: Computes availability in-memory on the client by analyzing the union of all events currently fetched for you and your selected friends.

### 9. Real-time Database Syncing
* **What it does**: If a friend blocks a slot, sends you a request, or updates their schedule, the changes are propagated to your screen instantly without a page refresh.
* **Database Mapping**: Secured by Supabase Realtime Channels (PostgreSQL changes replication). The browser client subscribes to WebSocket update notifications, which automatically trigger `renderCalendar()` and `updateSmartSuggestions()`.

### 10. Friend Chats
* **What it does**: Open the Chats destination on desktop or mobile, select an accepted friend, send messages, browse older history, and receive new messages live.
* **Database Mapping**: Messages are stored in the `messages` table. RLS restricts reads and writes to accepted conversation participants; Supabase Realtime broadcasts inserts to the participants.

### 11. ArcTime Premium (£5/month) — Group Chats & Blocked-Time Periods
* **Dedicated Premium Tab**: Accessible from the top segmented bar on desktop and bottom nav bar on mobile (`Calendar | Friends | Chats | Premium | Slots | Settings`). Displays subscription status, renewal date, friend Premium counts, and an interactive £5/month checkout & management flow (currently running in **Preview Mode** and ready to switch to live **Stripe GBP** billing via `ARCTIME_BILLING_MODE` in `supabase.js`).
* **Premium-to-Premium Group Chats**: Premium subscribers can create group chats in the Chats area and invite other active Premium friends (`group_chats`, `group_chat_members`, `group_messages`). Non-Premium friends cannot join, and expired subscriptions lock group chats behind a "Renew Premium" banner while preserving history.
* **Blocked-Time Sub-Periods**: When blocking personal time (e.g. `School 8:25 AM – 3:25 PM`), Premium users can attach period breakdowns (e.g. `08:25–09:25 Maths`, `09:25–10:25 Physics`) stored in `event_periods`. Only other active Premium friends can view these periods (even on `Free/Busy` privacy, hidden only on `Private`).
* **Stripe Edge Functions**: Ready-to-deploy Supabase Edge Functions live in `supabase/functions/` (`create-checkout-session`, `create-portal-session`, `stripe-webhook`) with step-by-step instructions in [docs/stripe-setup.md](./docs/stripe-setup.md).

---

## Resume Work Prompt (ArcTime Premium & Stripe Integration)

Copy and paste the prompt below into a new session whenever you're ready to continue from this exact point:

```text
We are continuing work on ArcTime (/home/aarav/Projects/arctime, hosted at https://arc-y7b.github.io/arctime/, Supabase project ref: bszdmkydzzujvctgihqk).

Current state already committed, deployed, and verified on main:
1. Full ArcTime Premium (£5/month GBP) UI, logic, database schema, and tests (49/49 passing via `node --test test/*.test.js`):
   - Dedicated Premium tab on desktop & mobile (`index.html`, `app.js`, `style.css`, `mobile.js`, `premium.js`).
   - Premium-to-Premium Group Chats (`group_chats`, `group_chat_members`, `group_messages`) inside Chats, with Renew Premium lock if expired (history preserved).
   - Premium-to-Premium Blocked-Time Sub-Periods (`event_periods`, e.g. school subjects inside a blocked slot), visible to Premium friends even on Free/Busy privacy (hidden only on Private).
2. Supabase database & Edge Functions are LIVE and verified:
   - `premium-migration.sql` is applied in Supabase (all 6 tables live: `subscriptions`, `stripe_webhook_events`, `group_chats`, `group_chat_members`, `group_messages`, `event_periods`).
   - All 3 Edge Functions are deployed on `bszdmkydzzujvctgihqk`:
     - `create-checkout-session` (verify_jwt: true)
     - `create-portal-session` (verify_jwt: true)
     - `stripe-webhook` (verify_jwt: false, signature verification + idempotency enabled)
   - `ARCTIME_BILLING_MODE` in `supabase.js` is set to `'stripe'` (`LIVE STRIPE GBP`).
3. Stripe Sandbox (Test Mode) end-to-end checkout & webhooks are VERIFIED:
   - Test Price `price_1UmI7hPeMv6FjVHZPqmL5im2` (£5.00/mo GBP) and Webhook `we_1UmIPqPeMv6FjVHZycFm7sLA` are active.
   - Both `@arc_y7b` and `@archub` completed £5.00 GBP test payments (`provider: 'stripe'`, `status: 'active'`), and `stripe_webhook_events` logged `checkout.session.completed` and `invoice.payment_succeeded` cleanly.
   - Stripe MCP server (`https://mcp.stripe.com`) is configured in `~/.gemini/config/mcp_config.json`.

What we can do next when we resume:
1. Test Premium-to-Premium features end-to-end between `@arc_y7b` and `@archub` (become friends, create a Premium Group Chat, add school periods inside a blocked slot, verify Stripe Customer Billing Portal cancel/manage flow).
2. Clean up old unused Dashboard placeholder Edge Functions (`clever-function`, `super-task`, `hyper-handler`) and revoke/rotate the temporary Supabase PAT.
3. Optional: authenticate the Stripe MCP server (`https://mcp.stripe.com`) in the new session and run `stripe_implementation_planner` for a final review.
4. When ready to accept real £5/month GBP payments (bank payouts active in Stripe):
   - Update Stripe Business Website URL to `https://arc-y7b.github.io/arctime/` and activate Stripe Customer Portal in Live Mode.
   - Create the Live Mode £5.00/mo GBP Product & Price + Live Webhook endpoint (`https://bszdmkydzzujvctgihqk.supabase.co/functions/v1/stripe-webhook`).
   - Update Supabase Edge Function Secrets (`STRIPE_SECRET_KEY`, `STRIPE_PREMIUM_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`) to Live Mode values.
   - Drop the 3 preview-mode RPCs in Supabase SQL Editor (`activate_preview_premium`, `cancel_preview_premium`, `expire_preview_premium`) per `docs/stripe-setup.md`.
```


