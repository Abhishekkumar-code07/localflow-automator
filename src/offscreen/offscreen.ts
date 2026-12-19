import { runWithFallback } from '../providers/fallback.ts';
import { runChat } from '../providers/index.ts';
import type { AiRequest, Message } from '../shared/types.ts';

const TIMEOUT_MS = 10 * 60_000;

const run = (jobId: string, request: AiRequest) =>
  runWithFallback(
    request,
    async ({ note, fallbacks, ...candidate }) => {
      if (candidate.model !== request.model || candidate.provider !== request.provider) {
        const { provider, model } = candidate;
        await chrome.runtime.sendMessage({ target: 'background', type: 'BACKUP', jobId, provider, model } satisfies Message);
      }
      return runChat(candidate, AbortSignal.timeout(TIMEOUT_MS));
    },
    (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  );

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message.target !== 'offscreen') return;
  sendResponse({}); // Acknowledge now; the answer is sent as its own message, which wakes the worker.
  const { jobId, request } = message;
  run(jobId, request).then(
    ({ text, used }) => {
      const switched = used === request ? undefined : { provider: used.provider, model: used.model, note: used.note };
      return chrome.runtime.sendMessage({ target: 'background', type: 'DONE', jobId, text, switched } satisfies Message);
    },
    (error: Error) =>
      chrome.runtime.sendMessage({ target: 'background', type: 'DONE', jobId, error: error.message } satisfies Message),
  );
});
