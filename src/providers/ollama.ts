import type { AiRequest } from '../shared/types.ts';
import { fetchJson, HttpError } from './http.ts';

const BASE = 'http://localhost:11434';
const HELP = 'Check that Ollama is running, and set OLLAMA_ORIGINS=chrome-extension://* if the connection fails.';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await fetchJson<T>('Ollama', BASE + path, init);
  } catch (error) {
    // 403 is how Ollama rejects an origin it doesn't allow.
    const originProblem = !(error instanceof HttpError) || error.status === 403;
    throw originProblem ? new Error(`${(error as Error).message} ${HELP}`) : error;
  }
}

export async function chat(request: AiRequest, signal?: AbortSignal): Promise<string> {
  const data = await call<{ message?: { content?: string } }>('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: request.model,
      stream: false,
      // Ollama's default context is small and silently drops the start of long pages.
      options: { num_ctx: 8192 },
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.user },
      ],
    }),
    signal,
  });
  return data.message?.content ?? '';
}

export async function listModels(): Promise<string[]> {
  const data = await call<{ models?: { name: string }[] }>('/api/tags', { signal: AbortSignal.timeout(10_000) });
  return (data.models ?? []).map((m) => m.name);
}
