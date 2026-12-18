import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { runChat } from '../src/providers/index.ts';
import { DEFAULT_SETTINGS } from '../src/shared/defaults.ts';
import { prepareRequest } from '../src/shared/prepare.ts';

const settings = { ...DEFAULT_SETTINGS, provider: 'nano' as const };
const page = { title: 't', url: 'https://example.com/a', text: 'jane@example.com', fields: [] };
const realFetch = globalThis.fetch;

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'LanguageModel');
  globalThis.fetch = realFetch;
});

test('runs on the device: no key, no network, session released', async () => {
  const seen: unknown[] = [];
  let destroyed = false;
  Reflect.set(globalThis, 'LanguageModel', {
    availability: async () => 'available',
    create: async (options: unknown) => {
      seen.push(options);
      return { prompt: async (input: string) => (seen.push(input), 'ok'), destroy: () => (destroyed = true) };
    },
  });
  globalThis.fetch = async () => assert.fail('must not use the network');
  const { request, redacted } = prepareRequest(settings, 'summarize', '', page);
  assert.equal(await runChat(request), 'ok');
  assert.equal(redacted, false);
  assert.ok(destroyed);
  assert.match(String(seen[1]), /jane@example.com/);
});

test('explains what to do when the model is missing', async () => {
  const { request } = prepareRequest(settings, 'summarize', '', page);
  await assert.rejects(runChat(request), /not available/);
  Reflect.set(globalThis, 'LanguageModel', { availability: async () => 'downloadable' });
  await assert.rejects(runChat(request), /press Download/);
});
