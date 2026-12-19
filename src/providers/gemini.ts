import type { AiRequest } from '../shared/types.ts';
import { fetchJson } from './http.ts';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface GenerateResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

export async function chat(request: AiRequest, signal?: AbortSignal): Promise<string> {
  const model = encodeURIComponent(request.model.replace(/^models\//, ''));
  const data = await fetchJson<GenerateResponse>('Gemini', `${BASE}/models/${model}:generateContent`, {
    method: 'POST',
    // Key goes in a header so it never appears in a URL.
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': request.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [
        {
          role: 'user',
          parts: [
            { text: request.user },
            ...(request.image ? [{ inlineData: { mimeType: 'image/jpeg', data: request.image.split(',')[1] } }] : []),
          ],
        },
      ],
    }),
    signal,
  });
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');
  const reason = data.promptFeedback?.blockReason ?? candidate?.finishReason;
  if (!text && reason) throw new Error(`Gemini gave no answer (${reason}).`);
  return text;
}

export async function listModels(apiKey: string): Promise<string[]> {
  const data = await fetchJson<{ models?: { name: string; supportedGenerationMethods?: string[] }[] }>(
    'Gemini',
    `${BASE}/models?pageSize=1000`,
    { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(10_000) },
  );
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''));
}
