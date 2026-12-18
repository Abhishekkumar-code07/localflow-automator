import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitize } from '../src/privacy/sanitizer.ts';

// Fake values, assembled at runtime so secret scanners don't flag this file.
const fakeKey = (prefix: string, length = 36) => prefix + 'a1B2'.repeat(length / 4);

const masks: [string, string, string][] = [
  ['email', 'Write to jane.doe+work@example.co.uk today', 'EMAIL'],
  ['URL-encoded email', '?u=jane%40example.com', 'EMAIL'],
  ['card with spaces', 'Card 4111 1111 1111 1111 exp', 'CARD'],
  ['card with dashes', '5500-0000-0000-0004', 'CARD'],
  ['US phone', 'Call (555) 123-4567 now', 'PHONE'],
  ['dashed phone', 'Call 555-123-4567 now', 'PHONE'],
  ['international phone', 'Call +44 20 7946 0958 now', 'PHONE'],
  ['10-digit mobile', 'Mobile: 98765 43210', 'PHONE'],
  ['OpenAI-style key', fakeKey('sk-'), 'API_KEY'],
  ['Google key', fakeKey('AIza'), 'API_KEY'],
  ['Groq key', fakeKey('gsk_'), 'API_KEY'],
  ['GitHub token', fakeKey('ghp_'), 'API_KEY'],
  ['AWS key id', 'AKIA' + 'ABCD1234ABCD1234', 'API_KEY'],
  ['bearer token', 'Authorization: Bearer abcdefghijklmnop1234', 'SECRET'],
  ['password assignment', 'password = hunter2hunter', 'SECRET'],
  ['private key', '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----', 'PRIVATE_KEY'],
];

for (const [name, input, type] of masks) {
  test(`masks ${name}`, () => {
    const { text, findings } = sanitize(input);
    assert.deepEqual(findings.map((f) => f.type), [type], text);
    assert.ok(text.includes(`[REDACTED_${type}]`));
  });
}

test('leaves ordinary text and numbers alone', () => {
  const input =
    'Released 2026-12-19 at 10:30. Price $1,299.99. Order 1234567890123. Version 1.2.3. IP 192.168.100.200. ' +
    'Range 2019-2024. The password field is required.';
  assert.deepEqual(sanitize(input), { text: input, findings: [] });
});

test('findings never contain the raw value', () => {
  const secrets = ['jane@example.com', '4111111111111111', '+14155552671', fakeKey('gsk_'), 'password: hunter2hunter'];
  const report = JSON.stringify(sanitize(secrets.join('\n')).findings);
  for (const raw of ['jane@example', '4111111111111111', '4155552671', fakeKey('gsk_'), 'hunter2']) {
    assert.ok(!report.includes(raw), raw);
  }
});
