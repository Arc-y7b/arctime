/**
 * email-validation.js - Pure email syntax, typo, fake-domain, and disposable-domain checks
 * used before creating an ArcTime account.
 */

const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const TLD_PATTERN = /^[a-z]{2,24}$/i;

const RESERVED_TLDS = new Set([
  'test',
  'invalid',
  'example',
  'localhost',
  'local',
  'internal',
  'lan',
  'home',
  'arpa'
]);

const FAKE_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.co.uk',
  'test.com',
  'test.org',
  'test.net',
  'fake.com',
  'fakeemail.com',
  'fakemail.com',
  'invalid.com',
  'none.com',
  'null.com',
  'noemail.com',
  'nope.com',
  'asdf.com',
  'asdfgh.com',
  'qwerty.com',
  'abc.com',
  'xyz.com',
  'email.invalid',
  'madeup.com'
]);

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamail.biz',
  'sharklasers.com',
  'grr.la',
  '10minutemail.com',
  '10minutemail.net',
  '10minmail.com',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempmailo.com',
  'mytemp.email',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'throwaway.email',
  'throwawaymail.com',
  'maildrop.cc',
  'trashmail.com',
  'trashmail.net',
  'getnada.com',
  'nada.email',
  'dispostable.com',
  'fakeinbox.com',
  'mintemail.com',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io',
  'mailnesia.com',
  'inboxkitten.com',
  'getairmail.com',
  'discard.email'
]);

const DOMAIN_TYPOS = new Map([
  ['gmial.com', 'gmail.com'],
  ['gmal.com', 'gmail.com'],
  ['gamil.com', 'gmail.com'],
  ['gnail.com', 'gmail.com'],
  ['gmai.com', 'gmail.com'],
  ['gmail.co', 'gmail.com'],
  ['gmail.con', 'gmail.com'],
  ['gmail.cm', 'gmail.com'],
  ['gmail.om', 'gmail.com'],
  ['gmaill.com', 'gmail.com'],
  ['googlemail.con', 'googlemail.com'],
  ['hotnail.com', 'hotmail.com'],
  ['hotmial.com', 'hotmail.com'],
  ['hotmal.com', 'hotmail.com'],
  ['hotmail.con', 'hotmail.com'],
  ['hotmail.co', 'hotmail.co.uk'],
  ['outlok.com', 'outlook.com'],
  ['outllok.com', 'outlook.com'],
  ['outlook.con', 'outlook.com'],
  ['iclod.com', 'icloud.com'],
  ['icoud.com', 'icloud.com'],
  ['icloud.con', 'icloud.com'],
  ['yahooo.com', 'yahoo.com'],
  ['yaho.com', 'yahoo.com'],
  ['yahoo.con', 'yahoo.com'],
  ['live.con', 'live.com'],
  ['protonmial.com', 'protonmail.com']
]);

function matchesDomainSet(domain, domainSet) {
  if (domainSet.has(domain)) return true;
  const parts = domain.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (domainSet.has(parent)) return true;
  }
  return false;
}

/**
 * Validates that an email address is syntactically sound, not a typo,
 * not a placeholder/fake domain, and not a disposable/burner provider.
 */
export function validateSignupEmailFormat(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) {
    return { valid: false, email, domain: '', reason: 'Please enter your email address.' };
  }

  if (email.length > 254 || /\s/.test(email) || !EMAIL_PATTERN.test(email)) {
    return { valid: false, email, domain: '', reason: 'Please enter a valid email address.' };
  }

  const [localPart, domain] = email.split('@');
  if (!localPart || localPart.length > 64 || localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return { valid: false, email, domain: domain || '', reason: 'Please enter a valid email address.' };
  }

  const domainLabels = domain.split('.');
  const tld = domainLabels[domainLabels.length - 1];
  if (!TLD_PATTERN.test(tld) || RESERVED_TLDS.has(tld)) {
    return {
      valid: false,
      email,
      domain,
      reason: 'Please use a real email address with a valid domain.'
    };
  }

  if (DOMAIN_TYPOS.has(domain)) {
    const suggestedDomain = DOMAIN_TYPOS.get(domain);
    const suggestion = `${localPart}@${suggestedDomain}`;
    return {
      valid: false,
      email,
      domain,
      suggestion,
      reason: `That email domain looks misspelled. Did you mean ${suggestion}?`
    };
  }

  if (matchesDomainSet(domain, FAKE_DOMAINS)) {
    return {
      valid: false,
      email,
      domain,
      reason: 'Placeholder or fake email domains cannot be used. Please enter your real email address.'
    };
  }

  if (matchesDomainSet(domain, DISPOSABLE_DOMAINS)) {
    return {
      valid: false,
      email,
      domain,
      reason: 'Temporary or disposable email addresses are not allowed. Please use a real email address.'
    };
  }

  return { valid: true, email, domain, reason: null };
}

export function isEmailNotConfirmedError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return msg.includes('email not confirmed') || msg.includes('email_not_confirmed');
}
