import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../src/core/engine.js';

const { maskText, unmaskText } = engine;

test('masks email, phone, IP, and API key into reversible placeholders', () => {
  const input =
    'Email me at alice@example.com or call +1-415-555-0199. Key: sk-proj-1234567890abcdefghij Server: 192.168.1.42';
  const out = maskText(input);

  assert.equal(out.count, 4);
  assert.doesNotMatch(out.text, /alice@example\.com/);
  assert.doesNotMatch(out.text, /sk-proj-1234567890abcdefghij/);
  assert.doesNotMatch(out.text, /192\.168\.1\.42/);
  assert.match(out.text, /\[EMAIL_1\]/);
  assert.match(out.text, /\[KEY_1\]/);
  assert.match(out.text, /\[IP_1\]/);
  assert.match(out.text, /\[PHONE_1\]/);

  // Round-trip restores exact original prompt locally
  assert.equal(unmaskText(out.text, out.mapping), input);
});

test('reuses identical placeholders for repeated values', () => {
  const out = maskText('Send copy to bob@test.io and CC bob@test.io.');
  assert.equal(out.count, 1);
  assert.equal(out.text, 'Send copy to [EMAIL_1] and CC [EMAIL_1].');
});

test('masks Luhn-valid credit card numbers and ignores invalid numbers', () => {
  const valid = maskText('Card: 4532 0151 1283 0366');
  assert.equal(valid.count, 1);
  assert.match(valid.text, /\[CARD_1\]/);

  const invalid = maskText('Order ID: 1234 5678 9012 3456');
  assert.equal(invalid.count, 0);
  assert.equal(invalid.text, 'Order ID: 1234 5678 9012 3456');
});

test('masks custom terms case-insensitively and reuses placeholder', () => {
  const out = maskText('Project Helios launches before Helios v2.', {
    customTerms: ['helios'],
  });
  assert.equal(out.count, 1);
  assert.equal(out.text, 'Project [SECRET_1] launches before [SECRET_1] v2.');
  assert.equal(unmaskText(out.text, out.mapping), 'Project Helios launches before Helios v2.');
});

test('respects disabled categories', () => {
  const out = maskText('Ping me at dev@site.org (10.0.0.1)', {
    categories: { emails: false, ips: true },
  });
  assert.equal(out.count, 1);
  assert.match(out.text, /dev@site\.org/);
  assert.match(out.text, /\[IP_1\]/);
});

test('handles empty text safely', () => {
  const out = maskText('');
  assert.equal(out.count, 0);
  assert.equal(out.text, '');
});
