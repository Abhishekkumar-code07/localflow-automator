import { sanitize } from '../privacy/sanitizer.ts';
import { GROQ_BACKUPS, MAX_PAGE_CHARS, PROVIDER_NAMES } from './defaults.ts';
import { formatQuestions, QUIZ_PROMPT } from './quiz.ts';
import { buildPrompt, SYSTEM_PROMPT } from './tasks.ts';
import type { AiRequest, Finding, PageData, ProviderId, Settings, TaskId } from './types.ts';

/** Ollama can proxy to hosted models, named like "gpt-oss:120b-cloud" or "glm-4.6:cloud". */
export function isOllamaCloudModel(model: string): boolean {
  return /[:-]cloud$/i.test(model.trim());
}

export function shouldRedact(provider: ProviderId, settings: Settings): boolean {
  if (provider === 'nano') return false; // runs inside Chrome
  if (provider !== 'ollama') return true;
  return settings.ollama.redact || isOllamaCloudModel(settings.ollama.model);
}

/** Query strings and fragments often carry tokens, so they are never sent. */
function stripUrl(url: string): string {
  try {
    const { origin, pathname } = new URL(url);
    return origin + pathname;
  } catch {
    return '';
  }
}

export interface Prepared {
  request: AiRequest;
  redacted: boolean;
  findings: Finding[];
  note?: string;
}

/** Other cloud models the user has a key for. Local providers are never switched. */
function backups(settings: Settings): Settings[] {
  const { provider, gemini, groq } = settings;
  if (provider !== 'gemini' && provider !== 'groq') return [];
  const groqModels = [...new Set([groq.model.trim(), ...GROQ_BACKUPS])].filter(Boolean);
  const onGroq = groq.apiKey.trim()
    ? groqModels.map((model): Settings => ({ ...settings, provider: 'groq', groq: { ...groq, model } }))
    : [];
  if (provider === 'gemini') return onGroq;
  const onGemini: Settings[] = gemini.apiKey.trim() && gemini.model.trim() ? [{ ...settings, provider: 'gemini' }] : [];
  return [...onGroq.filter((s) => s.groq.model !== groq.model.trim()), ...onGemini];
}

/** The single path from scraped data to an outgoing request, including any backups. */
export function prepareRequest(
  settings: Settings,
  task: TaskId,
  customPrompt: string,
  page: PageData,
): Prepared {
  const prepared = prepareOne(settings, task, customPrompt, page);
  if (settings.autoSwitch) {
    const others = backups(settings).map((s) => {
      const { request, note } = prepareOne(s, task, customPrompt, page);
      return { ...request, note };
    });
    if (others.length) prepared.request.fallbacks = others;
  }
  return prepared;
}

function prepareOne(
  settings: Settings,
  task: TaskId,
  customPrompt: string,
  page: PageData,
): Prepared {
  const { provider } = settings;
  const model = settings[provider].model.trim();
  const needsKey = provider === 'gemini' || provider === 'groq';
  const apiKey = needsKey ? settings[provider].apiKey.trim() : '';
  if (!model) throw new Error(`Choose a ${PROVIDER_NAMES[provider]} model in Settings.`);
  if (needsKey && !apiKey) {
    throw new Error(`Add your ${PROVIDER_NAMES[provider]} API key in Settings.`);
  }

  const fields = page.fields.map((f) => `${f.label}: ${f.value}`).join('\n');
  let content = [
    `Title: ${page.title}`,
    `URL: ${stripUrl(page.url)}`,
    '',
    // Questions go first so that truncating a long page doesn't cut them off.
    ...(page.questions ? [formatQuestions(page.questions), ''] : []),
    page.text,
    ...(fields ? ['', 'Form fields:', fields] : []),
  ].join('\n');
  // With questions, the custom prompt holds the user's extra instructions.
  let instruction = customPrompt.trim();
  if (page.questions) instruction = [QUIZ_PROMPT, instruction].filter(Boolean).join('\nAlso from the user: ');

  const redacted = shouldRedact(provider, settings);
  let findings: Finding[] = [];
  if (redacted) {
    // Redact before truncating, so a cut can't leave half a secret that no pattern matches.
    const cleanContent = sanitize(content);
    const cleanInstruction = sanitize(instruction);
    content = cleanContent.text;
    instruction = cleanInstruction.text;
    findings = [...cleanContent.findings, ...cleanInstruction.findings];
  }

  const limit = MAX_PAGE_CHARS[provider];
  let note: string | undefined;
  if (content.length > limit) {
    note = `Page was long: only the first ${limit.toLocaleString('en-US')} of ${content.length.toLocaleString('en-US')} characters were sent.`;
    content = content.slice(0, limit);
  }

  return {
    request: { provider, model, apiKey, system: SYSTEM_PROMPT, user: buildPrompt(page.questions ? 'custom' : task, instruction, content) },
    redacted,
    findings,
    note,
  };
}
