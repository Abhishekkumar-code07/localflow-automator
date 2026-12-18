import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explainLimit, isLongLimit } from '../src/providers/limits.ts';

const daily =
  'Groq returned 429: Rate limit reached on requests per day (RPD): Limit 100, Used 100. Please try again in 14m24s.';

test('a daily limit is not retried and says how long to wait', () => {
  assert.equal(isLongLimit(daily), true);
  assert.match(explainLimit(daily), /try again in 14m24s/);
});

test('a short per-minute limit is retried', () => {
  assert.equal(isLongLimit('Groq returned 429: tokens per minute (TPM). Please try again in 7.5s.'), false);
});
