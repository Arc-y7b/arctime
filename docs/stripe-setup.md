# Connecting Real £5/month Stripe Billing to ArcTime

ArcTime Premium is built with a clean billing adapter (`BILLING_MODE` in `supabase.js`) so you can test everything right now in **Preview Mode** and switch to live **£5/month GBP** payments the moment you set up a Stripe account and bank payouts — with **zero database or UI redesign**.

## 1. Create your Stripe Product & Price
1. Sign up at [stripe.com](https://stripe.com) and link your UK bank account for payouts.
2. In Stripe Dashboard → **Product Catalog**, create a product called **ArcTime Premium**.
3. Add a recurring monthly price of **£5.00 GBP / month**.
4. Copy the Price ID (starts with `price_...`) and your Secret Key (`sk_live_...` or `sk_test_...`).

## 2. Deploy the Supabase Edge Functions
Install the Supabase CLI and link your project (`bszdmkydzzujvctgihqk`):

```bash
supabase login
supabase link --project-ref bszdmkydzzujvctgihqk

supabase secrets set \
  STRIPE_SECRET_KEY=sk_live_... \
  STRIPE_PREMIUM_PRICE_ID=price_... \
  STRIPE_WEBHOOK_SECRET=whsec_...

supabase functions deploy create-checkout-session
supabase functions deploy create-portal-session
supabase functions deploy stripe-webhook --no-verify-jwt
```

## 3. Configure the Stripe Webhook
In Stripe Dashboard → **Developers → Webhooks → Add endpoint**:
- **Endpoint URL**: `https://bszdmkydzzujvctgihqk.supabase.co/functions/v1/stripe-webhook`
- **Events to listen for**:
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.payment_succeeded`
  - `invoice.payment_failed`
- Copy the signing secret (`whsec_...`) and save it via `supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...`.

## 4. Enable Stripe Customer Portal
In Stripe Dashboard → **Settings → Billing → Customer portal**, activate the portal so subscribers can update their card or cancel directly from the ArcTime Premium tab.

## 5. Flip ArcTime from Preview Mode to Live Stripe
1. In `supabase.js`, change:
   ```js
   const ARCTIME_BILLING_MODE = 'stripe';
   ```
2. In the Supabase SQL Editor, disable the preview-mode RPCs so only verified Stripe webhooks can activate Premium:
   ```sql
   DROP FUNCTION IF EXISTS public.activate_preview_premium();
   DROP FUNCTION IF EXISTS public.cancel_preview_premium();
   DROP FUNCTION IF EXISTS public.expire_preview_premium();
   ```
