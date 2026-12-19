import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChat } from '../src/providers/index.ts';
import { DEFAULT_SETTINGS } from '../src/shared/defaults.ts';
import { cropArea, GROQ_VISION_MODEL, prepareSnip } from '../src/shared/snip.ts';
import type { Settings } from '../src/shared/types.ts';

const settings = (over: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...over });
const gemini = { apiKey: 'g-key', model: 'gemini-3.5-flash-lite' };
const groq = { apiKey: 'q-key', model: 'openai/gpt-oss-20b' };

test('a selection is scaled to screenshot pixels and kept inside it', () => {
  assert.deepEqual(cropArea({ x: 10, y: 20, width: 100, height: 50 }, 800, 1600, 1200), {
    sx: 20, sy: 40, sw: 200, sh: 100, width: 200, height: 100,
  });
  const edge = cropArea({ x: 790, y: 590, width: 100, height: 100 }, 800, 800, 600);
  assert.equal(edge.sw, 10);
  assert.equal(edge.sh, 10);
});

test('a large selection is shrunk', () => {
  const area = cropArea({ x: 0, y: 0, width: 2000, height: 1000 }, 2000, 4000, 2000);
  assert.deepEqual([area.width, area.height], [1600, 800]);
});

test('Groq snips use its vision model, with Gemini behind it when switching is on', () => {
  const { request } = prepareSnip(settings({ provider: 'groq', groq, gemini, autoSwitch: true }), 'answer', '');
  assert.equal(request.model, GROQ_VISION_MODEL);
  assert.match(request.user, /only the answer/);
  assert.deepEqual(request.fallbacks?.map((f) => f.provider), ['gemini']);
  assert.equal(prepareSnip(settings({ provider: 'groq', groq, gemini }), 'short', '').request.fallbacks, undefined);
});

test('typed words are masked for the cloud and left alone for local Ollama', () => {
  const typed = 'mail it to someone@example.com';
  const cloud = prepareSnip(settings({ provider: 'gemini', gemini }), 'short', typed);
  assert.match(cloud.request.user, /\[REDACTED_EMAIL\]/);
  assert.equal(cloud.findings.length, 1);
  assert.match(prepareSnip(settings({ provider: 'ollama' }), 'short', typed).request.user, /someone@example\.com/);
});

test('problems are reported before the user drags', () => {
  assert.throws(() => prepareSnip(settings({ provider: 'nano' }), 'short', ''), /Gemini Nano/);
  assert.throws(() => prepareSnip(settings({ provider: 'gemini' }), 'short', ''), /API key/);
});

test('each provider sends the picture in its own format, and text requests are unchanged', async (t) => {
  const bodies: any[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/api/show')) return Response.json({ capabilities: ['vision'] });
    bodies.push(JSON.parse(init.body as string));
    return Response.json({ message: { content: 'ok' }, choices: [{ message: { content: 'ok' } }], candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
  });
  const base = { model: 'm', apiKey: 'k', system: 's', user: 'u' };
  for (const provider of ['gemini', 'groq', 'ollama'] as const) {
    await runChat({ ...base, provider, image: 'data:image/jpeg;base64,QUJD' });
    await runChat({ ...base, provider });
  }
  const [gemini, geminiText, groq, groqText, ollama, ollamaText] = bodies;
  assert.deepEqual(gemini.contents[0].parts[1], { inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } });
  assert.deepEqual(geminiText.contents[0].parts, [{ text: 'u' }]);
  assert.equal(groq.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,QUJD');
  assert.equal(groqText.messages[1].content, 'u');
  assert.deepEqual(ollama.messages[1].images, ['QUJD']);
  assert.deepEqual(ollamaText.messages[1], { role: 'user', content: 'u' });
});
