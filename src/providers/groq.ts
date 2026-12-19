import type { AiRequest } from '../shared/types.ts';
import { fetchJson } from './http.ts';

const BASE = 'https://api.groq.com/openai/v1';

export async function chat(request: AiRequest, signal?: AbortSignal): Promise<string> {
  const data = await fetchJson<{ choices?: { message?: { content?: string } }[] }>(
    'Groq',
    `${BASE}/chat/completions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${request.apiKey}` },
      body: JSON.stringify({
        model: request.model,
        messages: [
          { role: 'system', content: request.system },
          {
            role: 'user',
            content: request.image
              ? [
                  { type: 'text', text: request.user },
                  { type: 'image_url', image_url: { url: request.image } },
                ]
              : request.user,
          },
        ],
      }),
      signal,
    },
  );
  return data.choices?.[0]?.message?.content ?? '';
}

export async function listModels(apiKey: string): Promise<string[]> {
  const data = await fetchJson<{ data?: { id: string }[] }>('Groq', `${BASE}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  return (data.data ?? [])
    .map((m) => m.id)
    .filter((id) => !/whisper|tts|guard|orpheus/i.test(id))
    .sort();
}
