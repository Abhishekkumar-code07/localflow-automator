import { insertCode } from '../content/insert.ts';
import { listModels } from '../providers/index.ts';
import * as nano from '../providers/nano.ts';
import { readCommand } from '../shared/command.ts';
import { PROVIDER_NAMES } from '../shared/defaults.ts';
import { isOllamaCloudModel } from '../shared/prepare.ts';
import { codeInReply } from '../shared/reply-code.ts';
import {
  clearAuditLog,
  clearChat,
  getAuditLog,
  getChat,
  getDraft,
  getJob,
  getSettings,
  getSnipStyle,
  saveDraft,
  saveSettings,
  saveSnipStyle,
} from '../shared/storage.ts';
import { setUpVoice } from './voice.ts';
import type { SnipStyle } from '../shared/snip.ts';
import type { AnswerMode, AuditEntry, Chat, Job, Message, ProviderId, Settings, TaskId } from '../shared/types.ts';

const $ = <T extends HTMLElement = HTMLInputElement>(selector: string) => document.querySelector<T>(selector)!;

const input = $<HTMLTextAreaElement>('#message');
const sendButton = $<HTMLButtonElement>('#send');
const modelSelect = $<HTMLSelectElement>('#models');
const modeRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="mode"]')];
const selectedMode = () => modeRadios.find((r) => r.checked)!.value as AnswerMode;
const chips = [...document.querySelectorAll<HTMLButtonElement>('[data-task]')];
const providerRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="provider"]')];

let settings: Settings;
let job: Job | undefined;
let chat: Chat = { messages: [] };

// Tabs
for (const button of document.querySelectorAll<HTMLButtonElement>('nav button')) {
  button.addEventListener('click', () => {
    for (const other of document.querySelectorAll<HTMLButtonElement>('nav button')) {
      other.classList.toggle('active', other === button);
      $(`#${other.dataset.tab}`).hidden = other !== button;
    }
  });
}

// Settings
function showProvider(): void {
  for (const panel of document.querySelectorAll<HTMLElement>('[data-provider]')) {
    panel.hidden = panel.dataset.provider !== settings.provider;
  }
  const local =
    settings.provider === 'nano' || (settings.provider === 'ollama' && !isOllamaCloudModel(settings.ollama.model));
  $('#load-models').hidden = settings.provider === 'nano';
  if (settings.provider === 'nano') void showNanoStatus();
  $('#badge').textContent = `${PROVIDER_NAMES[settings.provider]} · ${local ? 'local' : 'cloud, redacted'}`;
}

const NANO_STATUS: Record<nano.NanoStatus, string> = {
  available: 'Ready to use.',
  downloadable: 'Not downloaded yet. It is a few GB, so use an unmetered connection.',
  downloading: 'Chrome is downloading the model. Press Download to see progress.',
  unavailable:
    'Not available on this computer. It needs Chrome 138+, 22 GB free disk space, and more than 4 GB of video memory or 16 GB of RAM with 4 cores.',
};

async function showNanoStatus(): Promise<void> {
  const state = await nano.status().catch(() => 'unavailable' as const);
  $('#nano-status').textContent = NANO_STATUS[state];
  $('#nano-download').hidden = state === 'available' || state === 'unavailable';
}

function fillSettings(): void {
  for (const radio of providerRadios) radio.checked = radio.value === settings.provider;
  $('#ollama-model').value = settings.ollama.model;
  $('#ollama-redact').checked = settings.ollama.redact;
  $('#auto-switch').checked = settings.autoSwitch === true;
  $('#gemini-key').value = settings.gemini.apiKey;
  $('#gemini-model').value = settings.gemini.model;
  $('#groq-key').value = settings.groq.apiKey;
  $('#groq-model').value = settings.groq.model;
  showProvider();
}

function readSettings(): void {
  settings = {
    provider: providerRadios.find((r) => r.checked)!.value as ProviderId,
    ollama: { model: $('#ollama-model').value.trim(), redact: $('#ollama-redact').checked },
    nano: settings.nano,
    autoSwitch: $('#auto-switch').checked,
    gemini: { apiKey: $('#gemini-key').value.trim(), model: $('#gemini-model').value.trim() },
    groq: { apiKey: $('#groq-key').value.trim(), model: $('#groq-model').value.trim() },
  };
  showProvider();
  void saveSettings(settings);
}

// "input" rather than "change": the popup can close before a field loses focus.
$('#settings').addEventListener('input', (event) => {
  if (event.target === modelSelect) return;
  readSettings();
});
for (const radio of providerRadios) {
  radio.addEventListener('change', () => {
    modelSelect.hidden = true;
    $('#settings-status').textContent = '';
  });
}

$('#load-models').addEventListener('click', async () => {
  const { provider } = settings;
  const status = $('#settings-status');
  const needsKey = provider === 'gemini' || provider === 'groq';
  const apiKey = needsKey ? settings[provider].apiKey : '';
  modelSelect.hidden = true;
  if (needsKey && !apiKey) {
    status.textContent = 'Enter your API key first.';
    return;
  }
  status.textContent = 'Connecting…';
  try {
    const models = await listModels(provider, apiKey);
    if (provider !== settings.provider) return;
    status.textContent = models.length
      ? `Connected. ${models.length} ${models.length === 1 ? 'model' : 'models'} available.`
      : 'Connected, but no models were found. For Ollama, run "ollama pull llama3.2".';
    modelSelect.replaceChildren(new Option('Pick a model…', ''), ...models.map((m) => new Option(m, m)));
    modelSelect.hidden = models.length === 0;
  } catch (error) {
    status.textContent = (error as Error).message;
  }
});

$('#nano-download').addEventListener('click', async () => {
  const status = $('#nano-status');
  const button = $<HTMLButtonElement>('#nano-download');
  button.disabled = true;
  status.textContent = 'Starting the download…';
  try {
    await nano.download((fraction) => (status.textContent = `Downloading… ${Math.round(fraction * 100)}%`));
    await showNanoStatus();
  } catch (error) {
    status.textContent = (error as Error).message;
  }
  button.disabled = false;
});

modelSelect.addEventListener('change', () => {
  if (!modelSelect.value) return;
  $(`#${settings.provider}-model`).value = modelSelect.value;
  readSettings();
});

// Shortcut. Only Chrome can set it, on its own page.
async function showShortcut(): Promise<void> {
  const commands = await chrome.commands.getAll();
  const key = commands.find((c) => c.name === '_execute_action')?.shortcut;
  $('#shortcut').textContent = key ? `${key} opens LocalFlow.` : 'No shortcut set for opening LocalFlow.';
  const snip = commands.find((c) => c.name === 'snip')?.shortcut;
  $('#snip-shortcut').textContent = snip ? `${snip} starts a snip.` : 'No shortcut set for Snip and solve.';
  const voice = commands.find((c) => c.name === 'voice')?.shortcut;
  $('#voice-shortcut').textContent = voice ? `${voice} opens LocalFlow and listens.` : 'No shortcut set for the microphone.';
}
$('#change-shortcut').addEventListener('click', () => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
void showShortcut();

// Mode
function showMode(): void {
  const auto = selectedMode() === 'auto';
  $('#confirm-row').hidden = !auto;
  $('#double-row').hidden = !auto;
  $('#pick-next').hidden = !auto;
  $('#solve').textContent = auto ? 'Complete quiz' : 'Solve questions';
  $('#mode-hint').textContent = auto
    ? 'Type "complete all" to answer, click and submit. Anything else is a question.'
    : 'Answers appear here; the page is not touched.';
}

function rememberDraft(): void {
  void saveDraft({
    customPrompt: input.value,
    mode: selectedMode(),
    confirmed: $('#confirm').checked,
    doubleCheck: $('#double').checked,
  });
}

for (const radio of modeRadios) {
  radio.addEventListener('change', () => {
    showMode();
    rememberDraft();
  });
}
$('#confirm').addEventListener('change', rememberDraft);
$('#double').addEventListener('change', rememberDraft);
// Saved on every keystroke, because the popup can close at any moment.
input.addEventListener('input', rememberDraft);

// Conversation
function bubble(className: string, text: string): HTMLLIElement {
  const item = document.createElement('li');
  item.className = className;
  item.textContent = text;
  return item;
}

function render(): void {
  const list = $('#messages');
  const items = chat.messages.map((m) => bubble(m.role, m.text));
  const running = job?.status === 'running';
  if (running) items.push(bubble('pending', `Working… ${job?.progress ?? ''}`));
  if (chat.pendingId) items.push(bubble('pending', 'Thinking…'));
  list.replaceChildren(...items);
  list.scrollTop = list.scrollHeight;

  $('#cancel').hidden = !running;
  $('#copy').hidden = !chat.messages.some((m) => m.role === 'assistant');
  $('#insert').hidden = !lastCode();
  sendButton.disabled = Boolean(chat.pendingId);
  $<HTMLButtonElement>('#snip').disabled = Boolean(chat.pendingId);
  for (const chip of chips) chip.disabled = running;
}

/** The code in the latest reply, if it has any. */
const lastCode = () => codeInReply(chat.messages.findLast((m) => m.role === 'assistant')?.text ?? '');

/** Puts that code in the page's editor. Returns false if it couldn't. */
async function insertLastCode(): Promise<boolean> {
  const code = lastCode();
  const tabId = await activeTabId();
  if (!code || tabId === undefined) {
    setStatus('The last reply has no code to insert.');
    return false;
  }
  const done = await chrome.scripting
    .executeScript({ target: { tabId }, func: insertCode, args: [code], world: 'MAIN' })
    .then(([result]) => result?.result === true)
    .catch(() => false);
  setStatus(
    done
      ? "Replaced the editor's code (Ctrl+Z in the editor undoes it). Check it, then run it yourself."
      : 'No code editor that can be filled was found here. Use Copy and paste it instead.',
  );
  return done;
}

const setStatus = (text: string) => ($('#status').textContent = text);

async function send(message: Message): Promise<boolean> {
  const response = await chrome.runtime.sendMessage(message);
  if (response?.error) setStatus(response.error);
  return !response?.error;
}

async function activeTabId(): Promise<number | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

/** Runs a task on the page. Returns false if it didn't start. */
async function runTask(task: TaskId, label: string): Promise<boolean> {
  const mode = task === 'answer' ? selectedMode() : 'manual';
  if (mode === 'auto' && !$('#confirm').checked) {
    setStatus('Tick the box once to allow automatic submitting.');
    return false;
  }
  const tabId = await activeTabId();
  if (tabId === undefined) return false;
  setStatus('');
  const started = await send({
    target: 'background',
    type: 'RUN_TASK',
    tabId,
    task,
    label,
    customPrompt: '',
    includeForms: $('#forms').checked,
    mode,
    doubleCheck: $('#double').checked,
  });
  // Get out of the way once an automatic run is under way. Failures stay on screen.
  if (started && mode === 'auto' && (await getJob())?.status === 'running') window.close();
  return started;
}

function setMode(mode: AnswerMode): void {
  for (const radio of modeRadios) radio.checked = radio.value === mode;
  showMode();
  rememberDraft();
}

/** One box for both: an order is carried out, anything else is a question. */
async function submitMessage(spoken = false): Promise<void> {
  const text = input.value.trim();
  if (!text) return;
  const command = readCommand(text, spoken);
  // Stop works even while an answer is still on its way.
  if (sendButton.disabled && command?.kind !== 'stop') return;
  input.value = '';

  let sent = true;
  if (command?.kind === 'stop') {
    if (job?.status === 'running') sent = await send({ target: 'background', type: 'CANCEL' });
    else setStatus('Nothing is running.');
  } else if (command?.kind === 'insert') {
    sent = await insertLastCode();
  } else if (command?.kind === 'snip') {
    $<HTMLButtonElement>('#snip').click();
  } else if (command?.kind === 'auto-mode' || command?.kind === 'manual-mode') {
    setMode(command.kind === 'auto-mode' ? 'auto' : 'manual');
    setStatus(command.kind === 'auto-mode' ? 'Automatic mode.' : 'Manual mode.');
  } else if (command?.kind === 'summarize' || command?.kind === 'extract') {
    sent = await runTask(command.kind, text);
  } else if (command?.kind === 'quiz') {
    if (command.auto) setMode('auto');
    sent = await runTask('answer', text);
  } else {
    const tabId = await activeTabId();
    setStatus('');
    sent = tabId !== undefined && (await send({ target: 'background', type: 'CHAT', tabId, question: text }));
  }
  // Give the text back if nothing came of it.
  if (!sent) input.value = text;
  rememberDraft();
}

sendButton.addEventListener('click', () => void submitMessage());
const toggleVoice = setUpVoice({
  button: $<HTMLButtonElement>('#voice'),
  input,
  setStatus: (text) => setStatus(text),
  onSpoken: (send) => {
    if (send) void submitMessage(true);
    else rememberDraft();
  },
});
input.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey) return;
  event.preventDefault();
  void submitMessage();
});
for (const chip of chips) {
  chip.addEventListener('click', () => void runTask(chip.dataset.task as TaskId, chip.textContent!));
}

// Snip and solve, and pointing at a Next button. Both carry on in the page, so the popup gets out of the way.
const snipStyle = $<HTMLSelectElement>('#snip-style');
snipStyle.addEventListener('change', () => void saveSnipStyle(snipStyle.value as SnipStyle));
$('#snip').addEventListener('click', async () => {
  const tabId = await activeTabId();
  if (tabId === undefined) return;
  setStatus('');
  await saveSnipStyle(snipStyle.value as SnipStyle);
  if (!(await send({ target: 'background', type: 'SNIP', tabId, instructions: input.value.trim() }))) return;
  input.value = '';
  rememberDraft();
  window.close();
});
$('#pick-next').addEventListener('click', async () => {
  const tabId = await activeTabId();
  if (tabId !== undefined && (await send({ target: 'background', type: 'PICK_NEXT', tabId }))) window.close();
});

$('#cancel').addEventListener('click', () => void send({ target: 'background', type: 'CANCEL' }));
$('#insert').addEventListener('click', () => void insertLastCode());
$('#clear-chat').addEventListener('click', () => void clearChat());
$('#copy').addEventListener('click', async () => {
  const last = chat.messages.findLast((m) => m.role === 'assistant');
  await navigator.clipboard.writeText(last?.text ?? '');
  setStatus('Copied.');
});

// Audit log
function describe(entry: AuditEntry): HTMLLIElement {
  const item = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = `${entry.site} → ${PROVIDER_NAMES[entry.provider]} (${entry.model})`;
  const when = document.createElement('div');
  when.className = 'hint';
  when.textContent = new Date(entry.time).toLocaleString();
  const detail = document.createElement('div');
  if (entry.image) {
    const typed = entry.findings.length ? ` Masked ${entry.findings.length} in your typed words.` : '';
    detail.textContent = entry.redacted
      ? `Screenshot sent as it is: pictures can't be masked.${typed}`
      : 'Screenshot read by a local model.';
  } else if (!entry.redacted) detail.textContent = 'Local model: nothing masked.';
  else if (entry.findings.length === 0) detail.textContent = 'No sensitive patterns found.';
  else {
    const counts = new Map<string, number>();
    for (const f of entry.findings) {
      const key = `[REDACTED_${f.type}] ${f.preview}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    detail.textContent = `Masked ${entry.findings.length}: ` +
      [...counts].map(([key, n]) => (n > 1 ? `${key} ×${n}` : key)).join(', ');
  }
  item.append(title, when, detail);
  if (entry.switchedTo) {
    const moved = document.createElement('div');
    moved.textContent = `Limit reached, so also sent to ${entry.switchedTo}.`;
    item.append(moved);
  }
  return item;
}

function showAudit(log: AuditEntry[]): void {
  const list = $('#log');
  list.replaceChildren(...log.map(describe));
  if (log.length === 0) list.textContent = 'Nothing sent yet.';
}

$('#clear').addEventListener('click', () => void clearAuditLog());

chrome.storage.onChanged.addListener((changes) => {
  if (changes.job) job = changes.job.newValue as Job | undefined;
  if (changes.chat) chat = (changes.chat.newValue as Chat | undefined) ?? { messages: [] };
  if (changes.job || changes.chat) render();
  if (changes.job && job?.status === 'done' && job.note) setStatus(job.note);
  if (changes.audit) showAudit((changes.audit.newValue ?? []) as AuditEntry[]);
});

settings = await getSettings();
fillSettings();
snipStyle.value = await getSnipStyle();
const draft = await getDraft();
if (draft) {
  input.value = draft.customPrompt;
  for (const radio of modeRadios) radio.checked = radio.value === (draft.mode === 'auto' ? 'auto' : 'manual');
  $('#confirm').checked = draft.confirmed === true;
  $('#double').checked = draft.doubleCheck !== false;
}
showMode();
job = await getJob();
chat = await getChat();
render();
// The result is now on screen, so the icon mark has done its work.
if (job?.status !== 'running') void chrome.action.setBadgeText({ text: '' });
showAudit(await getAuditLog());

// The microphone shortcut: it opens the popup and listens, or stops listening if the popup is already open.
async function takeVoiceRequest(): Promise<void> {
  const { voiceRequest } = await chrome.storage.session.get('voiceRequest');
  if (typeof voiceRequest !== 'number') return;
  await chrome.storage.session.remove('voiceRequest');
  if (Date.now() - voiceRequest < 3000) toggleVoice();
}
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.voiceRequest?.newValue) void takeVoiceRequest();
});
await takeVoiceRequest();
