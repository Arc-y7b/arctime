// Supabase Edge Function: stripe-webhook
// Verifies Stripe webhook signatures, enforces event ID idempotency,
// supports Stripe API 2025-03-31.basil (including Managed Payments & item-level period dates),
// and syncs £5/mo Premium subscription & invoice lifecycle into public.subscriptions.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@18?target=deno';

function mapStripeStatus(stripeStatus: string): 'active' | 'canceled' | 'expired' | 'past_due' {
  switch (stripeStatus) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
      return 'canceled';
    default:
      return 'expired';
  }
}

function getSubscriptionPeriodSeconds(sub: Stripe.Subscription): { startSec: number; endSec: number } {
  const firstItem = sub.items?.data?.[0] as unknown as {
    current_period_start?: number;
    current_period_end?: number;
  } | undefined;
  const legacySub = sub as unknown as {
    current_period_start?: number;
    current_period_end?: number;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = firstItem?.current_period_start ?? legacySub.current_period_start ?? sub.start_date ?? nowSec;
  const endSec = firstItem?.current_period_end ?? legacySub.current_period_end ?? (startSec + 30 * 86400);
  return { startSec, endSec };
}

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const legacy = (invoice as unknown as { subscription?: string | { id: string } | null }).subscription;
  if (typeof legacy === 'string' && legacy) return legacy;
  if (legacy && typeof legacy === 'object' && legacy.id) return legacy.id;

  const parentSub = invoice.parent?.subscription_details?.subscription;
  if (typeof parentSub === 'string' && parentSub) return parentSub;
  if (parentSub && typeof parentSub === 'object' && parentSub.id) return parentSub.id;
  return null;
}

Deno.serve(async (req) => {
  const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!stripeKey || !webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return new Response('Missing Stripe webhook secrets', { status: 503 });
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return new Response('Missing stripe-signature header', { status: 400 });
  }

  const rawBody = await req.text();
  const stripe = new Stripe(stripeKey, { apiVersion: '2025-03-31.basil' });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
  } catch (err) {
    return new Response(`Webhook signature verification failed: ${err?.message}`, { status: 400 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Idempotency guard: skip already-processed Stripe events
  const { data: alreadyProcessed } = await adminClient
    .from('stripe_webhook_events')
    .select('event_id')
    .eq('event_id', event.id)
    .maybeSingle();

  if (alreadyProcessed) {
    return new Response(JSON.stringify({ received: true, duplicate: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const resolveUserId = async (sub: Stripe.Subscription, fallbackUserId?: string): Promise<string | null> => {
    if (sub.metadata?.supabase_user_id) return sub.metadata.supabase_user_id;
    if (fallbackUserId) return fallbackUserId;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    if (!customerId) return null;
    const { data: existing } = await adminClient
      .from('subscriptions')
      .select('user_id')
      .eq('stripe_customer_id', customerId)
      .maybeSingle();
    return existing?.user_id || null;
  };

  const upsertSubscription = async (sub: Stripe.Subscription, fallbackUserId?: string) => {
    const userId = await resolveUserId(sub, fallbackUserId);
    if (!userId) return;

    const unitAmount = sub.items?.data?.[0]?.price?.unit_amount ?? 500;
    const currency = sub.items?.data?.[0]?.price?.currency ?? 'gbp';
    const { startSec, endSec } = getSubscriptionPeriodSeconds(sub);

    await adminClient.from('subscriptions').upsert({
      user_id: userId,
      plan: 'premium_monthly',
      status: mapStripeStatus(sub.status),
      price_gbp_pence: unitAmount,
      currency,
      provider: 'stripe',
      stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
      stripe_subscription_id: sub.id,
      current_period_start: new Date(startSec * 1000).toISOString(),
      current_period_end: new Date(endSec * 1000).toISOString(),
      cancel_at_period_end: Boolean(sub.cancel_at_period_end),
      updated_at: new Date().toISOString()
    });
  };

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === 'subscription' && session.subscription) {
        const subId = typeof session.subscription === 'string'
          ? session.subscription
          : session.subscription.id;
        const sub = await stripe.subscriptions.retrieve(subId);
        await upsertSubscription(sub, session.client_reference_id || undefined);
      }
    } else if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const sub = event.data.object as Stripe.Subscription;
      await upsertSubscription(sub);
    } else if (
      event.type === 'invoice.payment_succeeded' ||
      event.type === 'invoice.payment_failed'
    ) {
      const invoice = event.data.object as Stripe.Invoice;
      const subId = getInvoiceSubscriptionId(invoice);
      if (subId) {
        const sub = await stripe.subscriptions.retrieve(subId);
        await upsertSubscription(sub);
      }
    }

    await adminClient.from('stripe_webhook_events').insert({
      event_id: event.id,
      event_type: event.type
    });
  } catch (err) {
    return new Response(`Webhook handler failed: ${err?.message}`, { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
});
