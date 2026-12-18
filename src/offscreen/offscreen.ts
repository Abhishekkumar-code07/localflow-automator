import { HttpError } from '../providers/http.ts';
import { runChat } from '../providers/index.ts';
import { explainLimit, isLongLimit } from '../providers/limits.ts';
import type { AiRequest, Message } from '../shared/types.ts';

const TIMEOUT_MS = 10 * 60_000;

/** Free cloud tiers limit requests per minute, which a multi-page run can reach. */
async function withRetry(request: AiRequest): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runChat(request, AbortSignal.timeout(TIMEOUT_MS));
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 429)) throw error;
      if (isLongLimit(error.message)) throw new Error(explainLimit(error.message));
      if (attempt > 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 15_000));
    }
  }
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message.target !== 'offscreen') return;
  sendResponse({}); // Acknowledge now; the answer is sent as its own message, which wakes the worker.
  const { jobId, request } = message;
  withRetry(request).then(
    (text) => chrome.runtime.sendMessage({ target: 'background', type: 'DONE', jobId, text } satisfies Message),
    (error: Error) =>
      chrome.runtime.sendMessage({ target: 'background', type: 'DONE', jobId, error: error.message } satisfies Message),
  );
});
