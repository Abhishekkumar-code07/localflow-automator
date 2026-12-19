// Snip and solve: show the selection box, cut the picture out, ask, and report in the chat and on the page.

import { selectArea, showAnswer } from '../content/snip.ts';
import { shouldRedact } from '../shared/prepare.ts';
import { cropArea, prepareSnip, type Rect } from '../shared/snip.ts';
import { addAuditEntry, getChat, getSettings, getSnipStyle, saveChat } from '../shared/storage.ts';
import type { Message } from '../shared/types.ts';
import { finishFollowUp } from './chat.ts';
import { ensureOffscreen, hasOffscreen } from './offscreen-host.ts';
import { inTab } from './quiz-runner.ts';

interface Pending {
  tabId: number;
  instructions: string;
}

/** Shows the selection box. The answer is requested once the user has dragged one. */
export async function startSnip(tabId: number, instructions: string): Promise<void> {
  if ((await getChat()).pendingId && (await hasOffscreen())) throw new Error('Still answering your last question.');
  const settings = await getSettings();
  prepareSnip(settings, await getSnipStyle(), instructions); // Fails here if a key or model is missing.
  const local = settings.provider === 'ollama' && !shouldRedact('ollama', settings);
  const warning = local ? '' : 'The picture goes to a cloud model as it is: nothing in it is hidden.';
  await chrome.storage.local.set({ snip: { tabId, instructions } satisfies Pending });
  await inTab(tabId, selectArea, [warning]).catch(() => {
    throw new Error('This page cannot be snipped. Chrome blocks extensions on its own pages and the Web Store.');
  });
}

async function crop(shot: string, rect: Rect, viewportWidth: number): Promise<string> {
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  const { sx, sy, sw, sh, width, height } = cropArea(rect, viewportWidth, bitmap.width, bitmap.height);
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d')!.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

/** The user has dragged a box: take the picture and ask. */
export async function takeSnip(
  { rect, viewportWidth }: Extract<Message, { type: 'SNIPPED' }>,
  tab: chrome.tabs.Tab | undefined,
): Promise<void> {
  const pending = (await chrome.storage.local.get('snip')).snip as Pending | undefined;
  if (!tab?.id || pending?.tabId !== tab.id) return;
  await chrome.storage.local.remove('snip');

  const id = `snip-${tab.id}-${crypto.randomUUID()}`;
  const chat = await getChat();
  chat.messages.push({ role: 'user', text: pending.instructions ? `✂ Snip: ${pending.instructions}` : '✂ Snip' });
  chat.pendingId = id;
  await saveChat(chat);

  try {
    const image = await crop(await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }), rect, viewportWidth);
    const settings = await getSettings();
    const { request, findings } = prepareSnip(settings, await getSnipStyle(), pending.instructions);
    for (const each of [request, ...(request.fallbacks ?? [])]) each.image = image;
    // Logged before sending, so a failed request is still on record.
    await addAuditEntry({
      id,
      time: Date.now(),
      site: URL.parse(tab.url ?? '')?.hostname || 'local page',
      provider: request.provider,
      model: request.model,
      redacted: shouldRedact(request.provider, settings),
      findings,
      image: true,
    });
    await inTab(tab.id, showAnswer, ['Reading the picture…']).catch(() => {});
    await ensureOffscreen();
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'CALL', jobId: id, request } satisfies Message);
  } catch (error) {
    await finishSnip(id, undefined, (error as Error).message);
  }
}

/** Puts the answer in the chat and on the page. */
export async function finishSnip(id: string, text?: string, error?: string): Promise<void> {
  if (!(await finishFollowUp(id, text, error))) return;
  const tabId = Number(id.split('-')[1]);
  await inTab(tabId, showAnswer, [error ?? text!]).catch(() => {});
}
