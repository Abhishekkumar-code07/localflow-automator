import { getChat } from '../shared/storage.ts';

const OFFSCREEN_URL = 'offscreen.html';

export async function hasOffscreen(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  return contexts.length > 0;
}

export async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Wait for slow AI model responses without the service worker being shut down.',
  });
}

export async function closeOffscreen(): Promise<void> {
  // A follow-up answer may still be on its way through the same document.
  if ((await getChat()).pendingId) return;
  if (await hasOffscreen()) await chrome.offscreen.closeDocument();
}
