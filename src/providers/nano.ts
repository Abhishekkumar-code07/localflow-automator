// Chrome's built-in model (Prompt API). It runs on this computer: no key, no request limit.
// It is available in extension pages (popup, offscreen document), not in the service worker.

import type { AiRequest } from '../shared/types.ts';

interface Session {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}

export type NanoStatus = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelApi {
  availability(options: object): Promise<NanoStatus>;
  create(options: object): Promise<Session>;
}

// The same options must be given to availability() and create().
const LANGUAGES = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

const api = () => (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;

const NOT_SUPPORTED =
  'Gemini Nano is not available. It needs Chrome 138 or newer, 22 GB of free disk space, and either more than 4 GB of video memory or 16 GB of RAM with 4 cores.';

export async function status(): Promise<NanoStatus> {
  return (await api()?.availability(LANGUAGES)) ?? 'unavailable';
}

/** Must be called from a click: Chrome only starts the download after a user action. */
export async function download(onProgress: (fraction: number) => void): Promise<void> {
  const model = api();
  if (!model) throw new Error(NOT_SUPPORTED);
  const session = await model.create({
    ...LANGUAGES,
    monitor(monitor: EventTarget) {
      monitor.addEventListener('downloadprogress', (event) => onProgress((event as Event & { loaded: number }).loaded));
    },
  });
  session.destroy();
}

export async function chat(request: AiRequest, signal?: AbortSignal): Promise<string> {
  const state = await status();
  if (state === 'unavailable') throw new Error(NOT_SUPPORTED);
  if (state !== 'available') {
    throw new Error('Gemini Nano is not downloaded yet. Open Settings, choose Gemini Nano and press Download.');
  }
  // A new session each time, so one request never carries over into another.
  const session = await api()!.create({
    ...LANGUAGES,
    initialPrompts: [{ role: 'system', content: request.system }],
    signal,
  });
  try {
    return await session.prompt(request.user, { signal });
  } catch (error) {
    const { name } = error as Error;
    if (name === 'QuotaExceededError') throw new Error('This page is too long for Gemini Nano. Try another provider.');
    if (name === 'NotSupportedError') throw new Error('Gemini Nano cannot handle the language on this page.');
    throw error;
  } finally {
    session.destroy();
  }
}

export async function listModels(): Promise<string[]> {
  return ['gemini-nano'];
}
