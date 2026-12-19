import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runWithFallback } from '../src/providers/fallback.ts';
import { HttpError } from '../src/providers/http.ts';
import { DEFAULT_SETTINGS } from '../src/shared/defaults.ts';
import { prepareRequest } from '../src/shared/prepare.ts';
import type { AiRequest, Settings } from '../src/shared/types.ts';

const request = (model: string, ...fallbacks: AiRequest[]): AiRequest => ({
  provider: 'groq', model, apiKey: 'k', system: '', user: '', fallbacks,
});
const daily = () => new HttpError(429, 'requests per day (RPD). Please try again in 14m.');
const noWait = async () => {};

test('moves to the next model at a daily limit and remembers it', async () => {
  const asked: string[] = [];
  const call = async (r: AiRequest) => {
    asked.push(r.model);
    if (r.model === 'a') throw daily();
    return 'ok';
  };
  const chain = request('a', request('b'));
  assert.equal((await runWithFallback(chain, call, noWait)).used.model, 'b');
  await runWithFallback(chain, call, noWait);
  assert.deepEqual(asked, ['a', 'b', 'b']);
});

test('skips a broken backup and explains when every limit is used up', async () => {
  const call = async (r: AiRequest) => {
    if (r.model === 'broken') throw new HttpError(404, 'no such model');
    throw daily();
  };
  await assert.rejects(runWithFallback(request('c', request('broken'), request('d')), call, noWait), /used up/);
});

test('waits and retries a per-minute limit when there is no backup', async () => {
  let calls = 0;
  const call = async () => {
    if (++calls < 3) throw new HttpError(429, 'tokens per minute');
    return 'ok';
  };
  assert.equal((await runWithFallback(request('e'), call, noWait)).text, 'ok');
  assert.equal(calls, 3);
});

test('a per-minute limit is still retried when the backups are broken', async () => {
  let own = 0;
  const call = async (r: AiRequest) => {
    if (r.model !== 'h') throw new Error('Could not connect to Gemini.');
    if (++own < 3) throw new HttpError(429, 'tokens per minute');
    return 'ok';
  };
  assert.equal((await runWithFallback(request('h', request('i')), call, noWait)).used.model, 'h');
});

test('gives up after three waits', async () => {
  const waits: number[] = [];
  const call = async () => {
    throw new HttpError(429, 'tokens per minute');
  };
  await assert.rejects(runWithFallback(request('j'), call, async (ms) => waits.push(ms)), /tokens per minute/);
  assert.deepEqual(waits, [15_000, 30_000, 45_000]);
});

test('other errors from the chosen model are not hidden', async () => {
  const call = async () => {
    throw new HttpError(401, 'bad key');
  };
  await assert.rejects(runWithFallback(request('f', request('g')), call, noWait), /bad key/);
});

const page = { title: 't', url: 'https://x.test/', text: 'mail a@b.com ' + 'word '.repeat(10_000), fields: [] };
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  provider: 'gemini',
  gemini: { apiKey: 'g', model: 'gem' },
  groq: { apiKey: 'q', model: 'openai/gpt-oss-20b' },
};

test('backups are masked and cut to fit their own provider', () => {
  const { request } = prepareRequest({ ...settings, autoSwitch: true }, 'summarize', '', page);
  assert.deepEqual(request.fallbacks!.map((r) => r.model), ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']);
  for (const backup of request.fallbacks!) {
    assert.ok(backup.user.length < 25_000);
    assert.ok(!backup.user.includes('a@b.com'));
  }
});

test('no backups when switched off, on a local model, or without another key', () => {
  assert.equal(prepareRequest(settings, 'summarize', '', page).request.fallbacks, undefined);
  const local = { ...settings, autoSwitch: true, provider: 'ollama' as const };
  assert.equal(prepareRequest(local, 'summarize', '', page).request.fallbacks, undefined);
  const noGemini = { ...settings, autoSwitch: true, provider: 'groq' as const, gemini: { apiKey: '', model: 'gem' } };
  const { request } = prepareRequest(noGemini, 'summarize', '', page);
  assert.deepEqual(request.fallbacks!.map((r) => r.provider), ['groq']);
});
