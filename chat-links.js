const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'io', 'co', 'uk', 'dev', 'app', 'ai', 'gg',
  'tv', 'xyz', 'info', 'biz', 'ly', 'sh', 'fm', 'cc', 'ca', 'de', 'fr', 'au',
  'eu', 'nl', 'es', 'br', 'jp', 'kr', 'sg', 'ie', 'nz', 'ch', 'se', 'pl', 'ee',
  'site', 'online', 'tech', 'cloud', 'page', 'link', 'store', 'blog', 'news',
  'live', 'wiki', 'ac', 'int', 'mil', 'pro', 'social', 'chat', 'agency',
  'design', 'studio', 'digital', 'media', 'games', 'space', 'codes', 'tools'
]);

const CONTEXTUAL_TLDS = new Set([
  'me', 'be', 'to', 'so', 'it', 'in', 'at', 'us', 'is', 'am', 'by', 'do',
  'go', 'id', 'my', 'no', 'nu', 'im', 'ws', 'gl'
]);

const URL_CANDIDATE_REGEX =
  /(https?:\/\/[^\s<>"'`]+|www\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{1,5})?(?:[/?#][^\s<>"'`]*)?|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}(?::\d{1,5})?(?:[/?#][^\s<>"'`]*)?)/gi;

const TRAILING_PUNCTUATION_REGEX = /[.,!?;:'"<>…]+$/;
const CLOSING_BRACKET_PAIRS = new Map([
  [')', '('],
  [']', '['],
  ['}', '{']
]);

function countChar(str, target) {
  let count = 0;
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === target) count += 1;
  }
  return count;
}

function trimTrailingPunctuation(raw) {
  let value = raw;
  while (value.length > 0) {
    const trimmed = value.replace(TRAILING_PUNCTUATION_REGEX, '');
    if (trimmed !== value) {
      value = trimmed;
      continue;
    }

    const lastChar = value[value.length - 1];
    const opener = CLOSING_BRACKET_PAIRS.get(lastChar);
    if (opener && countChar(value, lastChar) > countChar(value, opener)) {
      value = value.slice(0, -1);
      continue;
    }

    break;
  }
  return value;
}

function hasValidPrecedingBoundary(text, index, hasScheme) {
  if (index === 0) return true;
  const prevChar = text[index - 1];
  if (hasScheme) {
    return !/[a-z0-9_]/i.test(prevChar);
  }
  return /[\s(\[{"'<,;!?\u2014\u2013-]/.test(prevChar);
}

function isValidHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost') return true;
  if (hostname.startsWith('[') && hostname.endsWith(']')) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return true;
  const labels = hostname.split('.');
  return labels.length >= 2 && labels.every((label) => label.length > 0);
}

function validateBareDomain(candidate) {
  const hostMatch = candidate.match(/^([^:/?#]+)(?::\d{1,5})?([/?#].*)?$/);
  if (!hostMatch) return false;

  const rawHost = hostMatch[1];
  const remainder = hostMatch[2] || '';
  const labels = rawHost.split('.');
  if (labels.length < 2) return false;

  const rawTld = labels[labels.length - 1];
  const isAllLowerTld = rawTld === rawTld.toLowerCase();
  const isAllUpperHost = rawHost === rawHost.toUpperCase();
  if (!isAllLowerTld && !isAllUpperHost) return false;

  const tld = rawTld.toLowerCase();
  if (COMMON_TLDS.has(tld)) return true;

  if (CONTEXTUAL_TLDS.has(tld)) {
    const hasPathOrQuery = remainder.length > 1;
    return hasPathOrQuery || labels.length >= 3;
  }

  return false;
}

function toSafeHref(candidate) {
  const hasScheme = /^https?:\/\//i.test(candidate);
  const isWww = !hasScheme && /^www\./i.test(candidate);

  if (!hasScheme && !isWww && !validateBareDomain(candidate)) {
    return null;
  }

  const hrefCandidate = hasScheme ? candidate : `https://${candidate}`;
  let parsed;
  try {
    parsed = new URL(hrefCandidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!isValidHost(parsed.hostname)) {
    return null;
  }

  return parsed.href;
}

export function parseChatMessageLinks(text) {
  const input = String(text ?? '');
  if (!input) return [];

  const segments = [];
  let cursor = 0;

  URL_CANDIDATE_REGEX.lastIndex = 0;
  let match;
  while ((match = URL_CANDIDATE_REGEX.exec(input)) !== null) {
    const rawMatch = match[0];
    const startIndex = match.index;
    const hasScheme = /^https?:\/\//i.test(rawMatch);

    if (!hasValidPrecedingBoundary(input, startIndex, hasScheme)) {
      continue;
    }

    const cleanMatch = trimTrailingPunctuation(rawMatch);
    if (!cleanMatch) continue;

    const href = toSafeHref(cleanMatch);
    if (!href) continue;

    if (startIndex > cursor) {
      segments.push({ type: 'text', text: input.slice(cursor, startIndex) });
    }

    segments.push({ type: 'link', text: cleanMatch, href });
    cursor = startIndex + cleanMatch.length;
    URL_CANDIDATE_REGEX.lastIndex = cursor;
  }

  if (cursor < input.length) {
    segments.push({ type: 'text', text: input.slice(cursor) });
  }

  return segments;
}

export function appendChatMessageContent(container, text, doc = container.ownerDocument || document) {
  const segments = parseChatMessageLinks(text);
  segments.forEach((segment) => {
    if (segment.type === 'link') {
      const link = doc.createElement('a');
      link.className = 'chat-message-link';
      link.href = segment.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = segment.text;
      container.appendChild(link);
    } else {
      container.appendChild(doc.createTextNode(segment.text));
    }
  });
}
