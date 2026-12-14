// Supabase Edge Function: verify-email-domain
// Verifies that a signup email is syntactically valid, not a typo/fake/disposable domain,
// and resolves live DNS MX records proving the domain can actually receive email.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const TLD_PATTERN = /^[a-z]{2,24}$/i;

const RESERVED_TLDS = new Set([
  'test', 'invalid', 'example', 'localhost', 'local', 'internal', 'lan', 'home', 'arpa'
]);

const FAKE_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'example.co.uk',
  'test.com', 'test.org', 'test.net',
  'fake.com', 'fakeemail.com', 'fakemail.com', 'invalid.com',
  'none.com', 'null.com', 'noemail.com', 'nope.com',
  'asdf.com', 'asdfgh.com', 'qwerty.com', 'abc.com', 'xyz.com',
  'email.invalid', 'madeup.com'
]);

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz',
  'sharklasers.com', 'grr.la', '10minutemail.com', '10minutemail.net', '10minmail.com',
  'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com', 'mytemp.email',
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'throwaway.email', 'throwawaymail.com',
  'maildrop.cc', 'trashmail.com', 'trashmail.net', 'getnada.com', 'nada.email',
  'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com',
  'emailondeck.com', 'burnermail.io', 'mailnesia.com', 'inboxkitten.com',
  'getairmail.com', 'discard.email'
]);

const DOMAIN_TYPOS = new Map<string, string>([
  ['gmial.com', 'gmail.com'], ['gmal.com', 'gmail.com'], ['gamil.com', 'gmail.com'],
  ['gnail.com', 'gmail.com'], ['gmai.com', 'gmail.com'], ['gmail.co', 'gmail.com'],
  ['gmail.con', 'gmail.com'], ['gmail.cm', 'gmail.com'], ['gmail.om', 'gmail.com'],
  ['gmaill.com', 'gmail.com'], ['googlemail.con', 'googlemail.com'],
  ['hotnail.com', 'hotmail.com'], ['hotmial.com', 'hotmail.com'], ['hotmal.com', 'hotmail.com'],
  ['hotmail.con', 'hotmail.com'], ['hotmail.co', 'hotmail.co.uk'],
  ['outlok.com', 'outlook.com'], ['outllok.com', 'outlook.com'], ['outlook.con', 'outlook.com'],
  ['iclod.com', 'icloud.com'], ['icoud.com', 'icloud.com'], ['icloud.con', 'icloud.com'],
  ['yahooo.com', 'yahoo.com'], ['yaho.com', 'yahoo.com'], ['yahoo.con', 'yahoo.com'],
  ['live.con', 'live.com'], ['protonmial.com', 'protonmail.com']
]);

function matchesDomainSet(domain: string, domainSet: Set<string>): boolean {
  if (domainSet.has(domain)) return true;
  const parts = domain.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    if (domainSet.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body?.email || '').trim().toLowerCase();

    if (!email || email.length > 254 || /\s/.test(email) || !EMAIL_PATTERN.test(email)) {
      return jsonResponse({ valid: false, reason: 'Please enter a valid email address.' });
    }

    const [localPart, domain] = email.split('@');
    if (!localPart || localPart.length > 64 || localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
      return jsonResponse({ valid: false, domain: domain || '', reason: 'Please enter a valid email address.' });
    }

    const labels = domain.split('.');
    const tld = labels[labels.length - 1];
    if (!TLD_PATTERN.test(tld) || RESERVED_TLDS.has(tld)) {
      return jsonResponse({ valid: false, domain, reason: 'Please use a real email address with a valid domain.' });
    }

    if (DOMAIN_TYPOS.has(domain)) {
      const suggestion = `${localPart}@${DOMAIN_TYPOS.get(domain)}`;
      return jsonResponse({
        valid: false,
        domain,
        suggestion,
        reason: `That email domain looks misspelled. Did you mean ${suggestion}?`
      });
    }

    if (matchesDomainSet(domain, FAKE_DOMAINS)) {
      return jsonResponse({
        valid: false,
        domain,
        reason: 'Placeholder or fake email domains cannot be used. Please enter your real email address.'
      });
    }

    if (matchesDomainSet(domain, DISPOSABLE_DOMAINS)) {
      return jsonResponse({
        valid: false,
        domain,
        reason: 'Temporary or disposable email addresses are not allowed. Please use a real email address.'
      });
    }

    // Live DNS MX lookup: verifies the domain actually has active mail servers
    try {
      const mxRecords = await Deno.resolveDns(domain, 'MX');
      const usableMx = (mxRecords || []).filter(
        (rec) => typeof rec?.exchange === 'string' && rec.exchange.trim() !== '' && rec.exchange.trim() !== '.'
      );

      if (usableMx.length === 0) {
        return jsonResponse({
          valid: false,
          domain,
          reason: `We couldn't find an active mail server for "@${domain}". Please enter a real email address.`
        });
      }

      return jsonResponse({
        valid: true,
        domain,
        mxCount: usableMx.length
      });
    } catch (dnsError) {
      const name = (dnsError as Error)?.name || '';
      const msg = String((dnsError as Error)?.message || '').toLowerCase();
      if (name === 'NotFound' || msg.includes('no record') || msg.includes('nxdomain') || msg.includes('not found')) {
        return jsonResponse({
          valid: false,
          domain,
          reason: `We couldn't recognise the email domain "@${domain}". Please enter a real email address.`
        });
      }

      console.error('verify-email-domain transient DNS error:', dnsError);
      // Do not falsely lock out legitimate users on transient resolver timeout;
      // Supabase mandatory email confirmation still enforces inbox ownership.
      return jsonResponse({
        valid: true,
        domain,
        dnsSkipped: true
      });
    }
  } catch (err) {
    console.error('verify-email-domain error:', err);
    return jsonResponse({ valid: false, reason: 'Could not validate email address. Please try again.' }, 400);
  }
});
