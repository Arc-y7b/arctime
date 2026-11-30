import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChatMessageLinks, appendChatMessageContent } from '../chat-links.js';

test('plain text without links produces a single text segment', () => {
  assert.deepEqual(parseChatMessageLinks('Hey, are you free at 5pm?'), [
    { type: 'text', text: 'Hey, are you free at 5pm?' }
  ]);
});

test('detects http and https URLs including query params, hashes, and ports', () => {
  const message = 'Check https://arc-y7b.github.io/arctime/?date=2026-06-08&view=week#top and http://localhost:8000/test';
  assert.deepEqual(parseChatMessageLinks(message), [
    { type: 'text', text: 'Check ' },
    {
      type: 'link',
      text: 'https://arc-y7b.github.io/arctime/?date=2026-06-08&view=week#top',
      href: 'https://arc-y7b.github.io/arctime/?date=2026-06-08&view=week#top'
    },
    { type: 'text', text: ' and ' },
    {
      type: 'link',
      text: 'http://localhost:8000/test',
      href: 'http://localhost:8000/test'
    }
  ]);
});

test('detects www links and normalizes href with https://', () => {
  assert.deepEqual(parseChatMessageLinks('Visit www.example.com/events now'), [
    { type: 'text', text: 'Visit ' },
    {
      type: 'link',
      text: 'www.example.com/events',
      href: 'https://www.example.com/events'
    },
    { type: 'text', text: ' now' }
  ]);
});

test('detects bare domain links with common and contextual TLDs', () => {
  assert.deepEqual(parseChatMessageLinks('Repo: github.com/arc-y7b/arctime and video youtu.be/dQw4w9WgXcQ'), [
    { type: 'text', text: 'Repo: ' },
    {
      type: 'link',
      text: 'github.com/arc-y7b/arctime',
      href: 'https://github.com/arc-y7b/arctime'
    },
    { type: 'text', text: ' and video ' },
    {
      type: 'link',
      text: 'youtu.be/dQw4w9WgXcQ',
      href: 'https://youtu.be/dQw4w9WgXcQ'
    }
  ]);
});

test('strips trailing punctuation while preserving balanced parentheses in URLs', () => {
  assert.deepEqual(
    parseChatMessageLinks('See (https://en.wikipedia.org/wiki/URL_(disambiguation)), and https://example.com!'),
    [
      { type: 'text', text: 'See (' },
      {
        type: 'link',
        text: 'https://en.wikipedia.org/wiki/URL_(disambiguation)',
        href: 'https://en.wikipedia.org/wiki/URL_(disambiguation)'
      },
      { type: 'text', text: '), and ' },
      {
        type: 'link',
        text: 'https://example.com',
        href: 'https://example.com/'
      },
      { type: 'text', text: '!' }
    ]
  );
});

test('ignores emails, unsafe schemes, filenames, decimals, and accidental sentence joins', () => {
  const safeText =
    'Email user@example.com about app.js v3.11 done.So ok.be javascript:alert(1) data:text/html,<script> ftp://example.com';
  assert.deepEqual(parseChatMessageLinks(safeText), [
    { type: 'text', text: safeText }
  ]);
});

test('appendChatMessageContent creates safe anchor elements and text nodes without HTML parsing', () => {
  const children = [];
  const container = {
    appendChild(node) {
      children.push(node);
      return node;
    }
  };
  const mockDoc = {
    createElement(tagName) {
      return { tagName };
    },
    createTextNode(text) {
      return { nodeType: 3, textContent: text };
    }
  };

  appendChatMessageContent(container, '<b>hi</b> https://example.com/a', mockDoc);

  assert.equal(children.length, 2);
  assert.deepEqual(children[0], { nodeType: 3, textContent: '<b>hi</b> ' });
  assert.deepEqual(children[1], {
    tagName: 'a',
    className: 'chat-message-link',
    href: 'https://example.com/a',
    target: '_blank',
    rel: 'noopener noreferrer',
    textContent: 'https://example.com/a'
  });
});
