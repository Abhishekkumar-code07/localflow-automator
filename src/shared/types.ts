export type ProviderId = 'ollama' | 'nano' | 'gemini' | 'groq';

export type TaskId = 'summarize' | 'extract' | 'answer' | 'custom';

/** Manual only shows quiz answers. Automatic also selects them and submits. */
export type AnswerMode = 'manual' | 'auto';

export interface Question {
  id: number;
  multiple: boolean;
  /** The answer is typed into a box, so there are no options. */
  typed?: boolean;
  text: string;
  options: string[];
}

export interface Answer {
  q: number;
  options: number[];
  /** What to type, for typed questions. */
  text?: string;
}

export interface Settings {
  provider: ProviderId;
  ollama: { model: string; redact: boolean };
  nano: { model: string };
  gemini: { apiKey: string; model: string };
  groq: { apiKey: string; model: string };
  /** At a limit, carry on with another cloud model the user has a key for. */
  autoSwitch?: boolean;
}

export interface AiRequest {
  provider: ProviderId;
  model: string;
  apiKey: string;
  system: string;
  user: string;
  /** Tried in order when a limit is reached. */
  fallbacks?: AiRequest[];
  /** On a backup: how the page had to be cut to fit it. */
  note?: string;
}

export interface PageData {
  title: string;
  url: string;
  text: string;
  fields: { label: string; value: string }[];
  questions?: Question[];
}

export type RedactionType = 'PRIVATE_KEY' | 'API_KEY' | 'SECRET' | 'EMAIL' | 'CARD' | 'PHONE';

export interface Finding {
  type: RedactionType;
  /** Partially masked. The raw value is never kept. */
  preview: string;
}

export interface AuditEntry {
  id: string;
  time: number;
  site: string;
  provider: ProviderId;
  model: string;
  redacted: boolean;
  findings: Finding[];
  /** Set when a limit moved the request to another model. */
  switchedTo?: string;
}

export interface QuizRun {
  tabId: number;
  provider: ProviderId;
  instructions: string;
  /** Ask the model a second time before selecting. Costs an extra request per page. */
  doubleCheck: boolean;
  page: number;
  stage: 'answer' | 'check';
  questions: Question[];
  answers: Answer[];
  /** Question sets already handled, to notice when Next leads nowhere new. */
  seen: string[];
  log: string[];
  /** Questions with their options and chosen answers, for follow-up questions. */
  review: string[];
}

export interface Job {
  id: string;
  status: 'running' | 'done' | 'error';
  task: TaskId;
  site: string;
  startedAt: number;
  note?: string;
  progress?: string;
  /** Set for an Automatic mode run. */
  quiz?: QuizRun;
  text?: string;
  error?: string;
}

export interface Chat {
  messages: { role: 'user' | 'assistant' | 'error'; text: string }[];
  /** Set while an answer is on its way. */
  pendingId?: string;
}

export type Message =
  | { target: 'background'; type: 'CHAT'; tabId: number; question: string }
  | { target: 'background'; type: 'RUN_TASK'; tabId: number; task: TaskId; label: string; customPrompt: string; includeForms: boolean; mode: AnswerMode; doubleCheck: boolean }
  | { target: 'background'; type: 'CANCEL' }
  | { target: 'background'; type: 'DONE'; jobId: string; text?: string; error?: string; switched?: { provider: ProviderId; model: string; note?: string } }
  /** Sent before page content goes to a backup, so the audit log has it even if that fails. */
  | { target: 'background'; type: 'BACKUP'; jobId: string; provider: ProviderId; model: string }
  | { target: 'offscreen'; type: 'CALL'; jobId: string; request: AiRequest };
