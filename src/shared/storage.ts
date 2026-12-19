import type { SnipStyle } from './snip.ts';
import type { AnswerMode, AuditEntry, Chat, Job, NextButton, Settings } from './types.ts';
import { DEFAULT_SETTINGS } from './defaults.ts';

const MAX_AUDIT_ENTRIES = 50;

export async function getSettings(): Promise<Settings> {
  const stored = ((await chrome.storage.local.get('settings')).settings ?? {}) as Partial<Settings>;
  return {
    provider: stored.provider ?? DEFAULT_SETTINGS.provider,
    ollama: { ...DEFAULT_SETTINGS.ollama, ...stored.ollama },
    nano: { ...DEFAULT_SETTINGS.nano },
    autoSwitch: stored.autoSwitch ?? false,
    gemini: { ...DEFAULT_SETTINGS.gemini, ...stored.gemini },
    groq: { ...DEFAULT_SETTINGS.groq, ...stored.groq },
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

/** The unsent message and the mode, so they survive the popup closing. */
export interface Draft {
  customPrompt: string;
  mode: AnswerMode;
  /** The user has accepted what Automatic mode does. */
  confirmed: boolean;
  doubleCheck?: boolean;
}

export async function getDraft(): Promise<Draft | undefined> {
  return (await chrome.storage.local.get('draft')).draft as Draft | undefined;
}

export async function saveDraft(draft: Draft): Promise<void> {
  await chrome.storage.local.set({ draft });
}

export async function getJob(): Promise<Job | undefined> {
  return (await chrome.storage.local.get('job')).job as Job | undefined;
}

export async function saveJob(job: Job): Promise<void> {
  await chrome.storage.local.set({ job });
}

export async function getAuditLog(): Promise<AuditEntry[]> {
  return ((await chrome.storage.local.get('audit')).audit ?? []) as AuditEntry[];
}

export async function addAuditEntry(entry: AuditEntry): Promise<void> {
  const log = await getAuditLog();
  await chrome.storage.local.set({ audit: [entry, ...log].slice(0, MAX_AUDIT_ENTRIES) });
}

export async function markSwitched(id: string, switchedTo: string): Promise<void> {
  const log = await getAuditLog();
  await chrome.storage.local.set({ audit: log.map((e) => {
    if (e.id !== id || e.switchedTo?.includes(switchedTo)) return e;
    return { ...e, switchedTo: e.switchedTo ? `${e.switchedTo}, ${switchedTo}` : switchedTo };
  }) });
}

export async function clearAuditLog(): Promise<void> {
  await chrome.storage.local.remove('audit');
}

const MAX_CHAT_MESSAGES = 40;

export async function getChat(): Promise<Chat> {
  return ((await chrome.storage.local.get('chat')).chat ?? { messages: [] }) as Chat;
}

export async function saveChat(chat: Chat): Promise<void> {
  await chrome.storage.local.set({ chat: { ...chat, messages: chat.messages.slice(-MAX_CHAT_MESSAGES) } });
}

export async function clearChat(): Promise<void> {
  await chrome.storage.local.remove('chat');
}

export async function getSnipStyle(): Promise<SnipStyle> {
  return ((await chrome.storage.local.get('snipStyle')).snipStyle ?? 'short') as SnipStyle;
}

export async function saveSnipStyle(style: SnipStyle): Promise<void> {
  await chrome.storage.local.set({ snipStyle: style });
}

/** Next buttons the user pointed at, by site. */
export async function getNextButtons(): Promise<Record<string, NextButton>> {
  return ((await chrome.storage.local.get('nextButtons')).nextButtons ?? {}) as Record<string, NextButton>;
}

export async function saveNextButton(origin: string, button: NextButton): Promise<void> {
  await chrome.storage.local.set({ nextButtons: { ...(await getNextButtons()), [origin]: button } });
}
