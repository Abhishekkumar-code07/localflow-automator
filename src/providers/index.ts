import type { AiRequest, ProviderId } from '../shared/types.ts';
import * as gemini from './gemini.ts';
import * as groq from './groq.ts';
import * as nano from './nano.ts';
import * as ollama from './ollama.ts';

const PROVIDERS = { ollama, nano, gemini, groq };

export async function runChat(request: AiRequest, signal?: AbortSignal): Promise<string> {
  const text = (await PROVIDERS[request.provider].chat(request, signal)).trim();
  if (!text) throw new Error('The model returned an empty answer.');
  return text;
}

export function listModels(provider: ProviderId, apiKey: string): Promise<string[]> {
  return PROVIDERS[provider].listModels(apiKey);
}
