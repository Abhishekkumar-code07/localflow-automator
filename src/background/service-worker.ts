import { pickNextButton } from '../content/next.ts';
import { PROVIDER_NAMES } from '../shared/defaults.ts';
import { prepareRequest } from '../shared/prepare.ts';
import { addAuditEntry, getChat, getJob, getSettings, markSwitched, saveChat, saveJob, saveNextButton } from '../shared/storage.ts';
import type { Job, Message, ProviderId } from '../shared/types.ts';
import { askFollowUp, finishFollowUp } from './chat.ts';
import { closeOffscreen, ensureOffscreen, hasOffscreen } from './offscreen-host.ts';
import { readPage } from './page.ts';
import { continueQuiz, failQuiz, hidePanel, inTab, startQuiz } from './quiz-runner.ts';
import { finishSnip, startSnip, takeSnip } from './snip.ts';

// Keep API keys out of reach of anything running inside web pages.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// A mark on the toolbar icon shows the state from any tab, without the popup.
chrome.storage.onChanged.addListener((changes) => {
  const job = changes.job?.newValue as Job | undefined;
  if (!job) return;
  const [text, color] = job.status === 'running' ? ['●', '#1f6f5c'] : job.status === 'done' ? ['✓', '#1f6f5c'] : ['!', '#b3261e'];
  void chrome.action.setBadgeText({ text });
  void chrome.action.setBadgeBackgroundColor({ color });
  void chrome.action.setTitle({
    title: `LocalFlow: ${job.status === 'running' ? (job.progress ?? 'working…') : job.status === 'done' ? 'finished' : 'stopped, open to see why'}`,
  });
});

// A finished task reports into the same conversation the user typed it in.
chrome.storage.onChanged.addListener((changes) => {
  const before = changes.job?.oldValue as Job | undefined;
  const after = changes.job?.newValue as Job | undefined;
  if (!after || after.status === 'running' || before?.id !== after.id || before.status !== 'running') return;
  void getChat().then((chat) => {
    const failed = after.status === 'error';
    chat.messages.push({ role: failed ? 'error' : 'assistant', text: (failed ? after.error : after.text) ?? '' });
    return saveChat(chat);
  });
});

async function runTask(message: Extract<Message, { type: 'RUN_TASK' }>): Promise<void> {
  const current = await getJob();
  // A "running" job with no offscreen document is left over from a crash or restart.
  if (current?.status === 'running' && (await hasOffscreen())) {
    throw new Error('A task is already running.');
  }

  const job: Job = { id: crypto.randomUUID(), status: 'running', task: message.task, site: '', startedAt: Date.now() };
  await saveJob(job);
  const chat = await getChat();
  chat.messages.push({ role: 'user', text: message.label });
  await saveChat(chat);
  try {
    // Created first, so a run that is busy clicking also counts as running.
    await ensureOffscreen();
    const settings = await getSettings();
    if (message.task === 'answer' && message.mode === 'auto') {
      await startQuiz(job, message.tabId, settings.provider, message.customPrompt.trim(), message.doubleCheck);
      return;
    }

    const page = await readPage(message.tabId, message.includeForms).catch(() => {
      throw new Error('This page cannot be read. Chrome blocks extensions on its own pages and the Web Store.');
    });
    if (!page || (!page.text && page.fields.length === 0)) throw new Error('No readable text on this page.');

    const { request, redacted, findings, note } = prepareRequest(settings, message.task, message.customPrompt, page);
    job.site = URL.parse(page.url)?.hostname || 'local page';
    job.note = note;
    await saveJob(job);
    // Logged before sending, so a failed request is still on record.
    await addAuditEntry({
      id: job.id,
      time: job.startedAt,
      site: job.site,
      provider: request.provider,
      model: request.model,
      redacted,
      findings,
    });
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'CALL', jobId: job.id, request } satisfies Message);
  } catch (error) {
    await saveJob({ ...job, status: 'error', error: (error as Error).message });
    await closeOffscreen();
  }
}

const nameOf = (provider: ProviderId, model: string) => `${PROVIDER_NAMES[provider]} (${model})`;

/** Records in the audit log that page content is also going to a backup model. */
async function recordBackup({ jobId, provider, model }: Extract<Message, { type: 'BACKUP' }>): Promise<void> {
  const job = await getJob();
  await markSwitched(job?.id === jobId && job.quiz ? `${jobId}-${job.quiz.page}` : jobId, nameOf(provider, model));
}

/** Tells the user that a backup answered. */
async function noteSwitch(jobId: string, { provider, model, note }: NonNullable<Extract<Message, { type: 'DONE' }>['switched']>): Promise<void> {
  const job = await getJob();
  if (job?.id !== jobId || job.status !== 'running') return;
  const line = [`Limit reached, so ${nameOf(provider, model)} answered.`, note].filter(Boolean).join(' ');
  if (!job.quiz) job.note = line;
  else if (!job.quiz.log.includes(line)) job.quiz.log.push(line);
  await saveJob(job);
}

async function finishTask(message: Extract<Message, { type: 'DONE' }>): Promise<void> {
  if (message.switched) await noteSwitch(message.jobId, message.switched);
  if (message.jobId.startsWith('snip-')) return finishSnip(message.jobId, message.text, message.error);
  if (await finishFollowUp(message.jobId, message.text, message.error)) return;
  const job = await getJob();
  if (job?.id !== message.jobId || job.status !== 'running') return;
  if (job.quiz) {
    if (message.error) await failQuiz(job, message.error);
    else await continueQuiz(job, message.text!);
    return;
  }
  await saveJob(
    message.error
      ? { ...job, status: 'error', error: message.error }
      : { ...job, status: 'done', text: message.text },
  );
  await closeOffscreen();
}

async function cancelTask(): Promise<void> {
  const job = await getJob();
  if (job?.status !== 'running') return;
  const error = ['Stopped.', ...(job.quiz?.log ?? [])].join('\n');
  await saveJob({ ...job, status: 'error', error, progress: undefined });
  await closeOffscreen();
  if (job.quiz) await hidePanel(job.quiz.tabId);
}

async function pickNext(tabId: number): Promise<void> {
  await inTab(tabId, pickNextButton, []).catch(() => {
    throw new Error('This page cannot be read. Chrome blocks extensions on its own pages and the Web Store.');
  });
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'voice') {
    // The popup reads this and starts listening. Opening fails harmlessly if it is already open.
    void chrome.storage.session.set({ voiceRequest: Date.now() }).then(() => chrome.action.openPopup()).catch(() => {});
    return;
  }
  if (command !== 'snip' || tab?.id === undefined) return;
  // There is no popup to show a problem in, so it goes in the chat.
  void startSnip(tab.id, '').catch(async (error: Error) => {
    const chat = await getChat();
    chat.messages.push({ role: 'error', text: error.message });
    await saveChat(chat);
    await chrome.action.setBadgeText({ text: '!' });
  });
});

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message.target !== 'background') return;
  const work =
    message.type === 'RUN_TASK' ? runTask(message)
    : message.type === 'CHAT' ? askFollowUp(message)
    : message.type === 'DONE' ? finishTask(message)
    : message.type === 'BACKUP' ? recordBackup(message)
    : message.type === 'SNIP' ? startSnip(message.tabId, message.instructions)
    : message.type === 'SNIPPED' ? takeSnip(message, sender.tab)
    : message.type === 'PICK_NEXT' ? pickNext(message.tabId)
    : message.type === 'NEXT_PICKED' ? saveNextButton(URL.parse(sender.tab?.url ?? '')?.origin ?? '', message.button)
    : cancelTask();
  work.then(
    () => sendResponse({}),
    (error: Error) => sendResponse({ error: error.message }),
  );
  return true;
});
