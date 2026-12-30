import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../src/core/engine.js';

const { maskText, unmaskText, isValidMapping } = engine;

test('masks email, phone, IP, and API key into reversible placeholders', () => {
  const input =
    'Email me at alice@example.com or call +1-415-555-0199. Key: sk-proj-1234567890abcdefghij Server: 192.168.1.42';
  const out = maskText(input);

  assert.equal(out.count, 4);
  assert.doesNotMatch(out.text, /alice@example\.com/);
  assert.doesNotMatch(out.text, /sk-proj-1234567890abcdefghij/);
  assert.doesNotMatch(out.text, /192\.168\.1\.42/);
  assert.equal(unmaskText(out.text, out.mapping), input);
});

test('reuses identical placeholders for repeated values', () => {
  const out = maskText('Send copy to bob@test.io and CC bob@test.io.');
  assert.equal(out.count, 1);
  assert.equal(out.text, 'Send copy to [EMAIL_1] and CC [EMAIL_1].');
});

test('masks Luhn-valid cards and rejects zeros / invalid numbers', () => {
  const valid = maskText('Card: 4532 0151 1283 0366');
  assert.equal(valid.count, 1);
  assert.match(valid.text, /\[CARD_1\]/);

  const zeros = maskText('Empty: 0000 0000 0000 0000');
  assert.equal(zeros.count, 0);

  const invalid = maskText('Order ID: 1234 5678 9012 3456');
  assert.equal(invalid.count, 0);
});

test('single-pass prevents custom terms from corrupting built-ins or nesting placeholders', () => {
  const nested = maskText('secret project and secret', { customTerms: ['secret project', 'secret'] });
  assert.doesNotMatch(nested.text, /\[\[/);
  assert.equal(unmaskText(nested.text, nested.mapping), 'secret project and secret');

  const emailIntact = maskText('alice@example.com', { customTerms: ['com'] });
  assert.match(emailIntact.text, /^\[EMAIL_1\]$/);

  const keyIntact = maskText('sk-ant-api03-1234567890abcdefghij', { customTerms: ['api'] });
  assert.match(keyIntact.text, /^\[KEY_1\]$/);
});

test('deduplicates custom terms case-insensitively across calls', () => {
  const first = maskText('Project Helios', { customTerms: ['helios'] });
  const second = maskText('helios launch', { customTerms: ['helios'], existingMapping: first.mapping });
  assert.equal(first.text, 'Project [SECRET_1]');
  assert.equal(second.text, '[SECRET_1] launch');
  assert.equal(second.count, 0);
});

test('avoids placeholder collisions and chained unmasking', () => {
  const input = 'Literal [EMAIL_1] and real alice@example.com';
  const out = maskText(input);
  assert.match(out.text, /\[EMAIL_2\]/);
  assert.equal(unmaskText(out.text, out.mapping), input);

  // Single-pass unmasking does not expand values that look like placeholders
  const tricky = { '[SECRET_1]': '[SECRET_2]', '[SECRET_2]': 'boom' };
  assert.equal(unmaskText('[SECRET_1]', tricky), '[SECRET_2]');
});

test('detects modern secrets, IPv6, international phone, and rejects 1.2.3.4.5 and timestamps', () => {
  const s1 = maskText('ghp_123456789012345678901234567890123456');
  assert.match(s1.text, /\[KEY_1\]/);

  const s2 = maskText('bearer abcdefghijklmnopqrstuvwx+/=');
  assert.match(s2.text, /\[KEY_1\]/);

  const s3 = maskText('Host 2001:0db8:85a3:0000:0000:8a2e:0370:7334');
  assert.match(s3.text, /\[IP_1\]/);

  const s4 = maskText('Call +44 20 7946 0958');
  assert.match(s4.text, /\[PHONE_1\]/);

  const badIp = maskText('Version 1.2.3.4.5');
  assert.equal(badIp.count, 0);

  const ts = maskText('ts=1798642881');
  assert.equal(ts.count, 0);
});

test('respects disabled categories and validates mapping objects', () => {
  const out = maskText('Ping me at dev@site.org (10.0.0.1)', {
    categories: { emails: false, ips: true },
  });
  assert.equal(out.count, 1);
  assert.match(out.text, /dev@site\.org/);
  assert.equal(isValidMapping({ '[EMAIL_1]': 'a@b.com' }), true);
  assert.equal(isValidMapping({ bad: 'x' }), false);
});

test('handles empty text safely', () => {
  const out = maskText('');
  assert.equal(out.count, 0);
  assert.equal(out.text, '');
});
