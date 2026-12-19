// Follow-up questions. Each one is sent with the last result, the conversation so far and the current page.

import { prepareRequest } from '../shared/prepare.ts';
import { addAuditEntry, getChat, getJob, getSettings, saveChat } from '../shared/storage.ts';
import type { Message, PageData } from '../shared/types.ts';
import { closeOffscreen, ensureOffscreen, hasOffscreen } from './offscreen-host.ts';
import { readPage } from './page.ts';

const REMEMBERED_MESSAGES = 10;

export async function askFollowUp(message: Extract<Message, { type: 'CHAT' }>): Promise<void> {
  const chat = await getChat();
  // A pending question with no offscreen document is left over from a crash or restart.
  if (chat.pendingId && (await hasOffscreen())) throw new Error('Still answering your last question.');

  const earlier = chat.messages.filter((m) => m.role !== 'error').slice(-REMEMBERED_MESSAGES);
  const id = `chat-${crypto.randomUUID()}`;
  chat.messages.push({ role: 'user', text: message.question });
  chat.pendingId = id;
  await saveChat(chat);

  try {
    await ensureOffscreen();
    const job = await getJob();
    const empty: PageData = { title: '', url: '', text: '', fields: [] };
    // The chat still works on pages that can't be read.
    const page = (await readPage(message.tabId, false).catch(() => undefined)) ?? empty;
    const result = [job?.quiz?.review?.join('\n\n'), job?.text ?? job?.error].filter(Boolean).join('\n\n');
    // Put ahead of the page text, so a long page is what gets cut.
    page.text = [
      ...(result ? ['LAST RESULT:', result, ''] : []),
      ...(earlier.length
        ? ['CONVERSATION SO FAR:', ...earlier.map((m) => `${m.role === 'user' ? 'User' : 'You'}: ${m.text}`), '']
        : []),
      'CURRENT PAGE:',
      page.text,
    ].join('\n');

    const instruction = `Answer the user's follow-up question, using the content below where it helps. If you write code, give the complete code in one fenced code block.\nQuestion: ${message.question}`;
    const { request, redacted, findings } = prepareRequest(await getSettings(), 'custom', instruction, page);
    await addAuditEntry({
      id,
      time: Date.now(),
      site: URL.parse(page.url)?.hostname || 'chat',
      provider: request.provider,
      model: request.model,
      redacted,
      findings,
    });
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'CALL', jobId: id, request } satisfies Message);
  } catch (error) {
    await finishFollowUp(id, undefined, (error as Error).message);
  }
}

/** Returns false if the reply doesn't belong to the chat. */
export async function finishFollowUp(id: string, text?: string, error?: string): Promise<boolean> {
  const chat = await getChat();
  if (chat.pendingId !== id) return false;
  chat.messages.push(error ? { role: 'error', text: error } : { role: 'assistant', text: text! });
  delete chat.pendingId;
  await saveChat(chat);
  if ((await getJob())?.status !== 'running') await closeOffscreen();
  return true;
}
