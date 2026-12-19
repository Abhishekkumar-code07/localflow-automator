import type { ProviderId, Settings } from './types.ts';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'ollama',
  autoSwitch: false,
  ollama: { model: 'llama3.2', redact: false },
  nano: { model: 'gemini-nano' },
  gemini: { apiKey: '', model: 'gemini-3.5-flash-lite' },
  groq: { apiKey: '', model: 'openai/gpt-oss-20b' },
};

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  ollama: 'Ollama',
  nano: 'Gemini Nano',
  gemini: 'Gemini',
  groq: 'Groq',
};

/** Tried when the chosen Groq model reaches its limit. Each model has its own. */
export const GROQ_BACKUPS = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

/** Longest page content sent per request, in characters. */
export const MAX_PAGE_CHARS: Record<ProviderId, number> = {
  ollama: 20_000, // fits the 8k-token context requested from Ollama
  nano: 12_000, // the built-in model has a small context window
  gemini: 400_000,
  groq: 20_000, // free-tier tokens-per-minute limits are low
};
