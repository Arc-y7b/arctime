// Supabase Edge Function: create-checkout-session
// Creates a Stripe Checkout Session for ArcTime Premium (£5.00/month GBP).
// Pre-saves stripe_customer_id to avoid duplicate Stripe Customers on repeated checkout starts.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@18?target=deno';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY');
    const priceId = Deno.env.get('STRIPE_PREMIUM_PRICE_ID');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!stripeKey || !priceId || !supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Stripe billing secrets are not configured yet.' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: { user }, error: authError } = await adminClient.auth.getUser(
      authHeader.replace(/^Bearer\s+/i, '')
    );

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = await req.json().catch(() => ({}));
    const returnUrl = typeof body.returnUrl === 'string' && body.returnUrl.startsWith('http')
      ? body.returnUrl
      : 'https://arc-y7b.github.io/arctime/';

    const stripe = new Stripe(stripeKey, { apiVersion: '2025-03-31.basil' });

    const { data: existingSub } = await adminClient
      .from('subscriptions')
      .select('stripe_customer_id, status')
      .eq('user_id', user.id)
      .maybeSingle();

    let customerId = existingSub?.stripe_customer_id || undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { supabase_user_id: user.id }
      });
      customerId = customer.id;

      // Persist stripe_customer_id immediately without granting Premium access yet
      await adminClient.from('subscriptions').upsert({
        user_id: user.id,
        plan: 'premium_monthly',
        status: existingSub?.status || 'expired',
        price_gbp_pence: 500,
        currency: 'gbp',
        provider: 'stripe',
        stripe_customer_id: customerId,
        updated_at: new Date().toISOString()
      });
    }

    const separator = returnUrl.includes('?') ? '&' : '?';
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: `${returnUrl}${separator}premium=success`,
      cancel_url: `${returnUrl}${separator}premium=canceled`,
      subscription_data: {
        metadata: { supabase_user_id: user.id }
      }
    });

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || 'Failed to create checkout session' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
