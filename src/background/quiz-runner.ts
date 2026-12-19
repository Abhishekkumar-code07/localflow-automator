// Automatic mode. For each page: answer, check the answers again, select them, then press Next or Submit.
// Progress lives in the stored job, so a restarted service worker can carry on when a model reply arrives.

import {
  applyAnswers,
  buttonNames,
  clickNext,
  clickSubmit,
  collectQuestions,
  isAnswered,
  isUntouched,
  removePanel,
  showPanel,
} from '../content/quiz.ts';
import { prepareRequest } from '../shared/prepare.ts';
import { checkPrompt, mergeAnswers, parseAnswers } from '../shared/quiz.ts';
import { addAuditEntry, getJob, getNextButtons, getSettings, saveJob } from '../shared/storage.ts';
import type { Job, Message, ProviderId, Question } from '../shared/types.ts';
import { closeOffscreen, ensureOffscreen } from './offscreen-host.ts';
import { readPage } from './page.ts';

const MAX_PAGES = 100;

/** Thrown when the user has stopped the run. */
class Stopped extends Error {}

export async function inTab<Args extends unknown[], Result>(
  tabId: number,
  func: (...args: Args) => Result,
  args: Args,
): Promise<Awaited<Result> | undefined> {
  const [injection] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return injection?.result as Awaited<Result> | undefined;
}

export const hidePanel = (tabId: number) => inTab(tabId, removePanel, []).catch(() => {});

/** Presses Next, falling back to the button the user pointed at on this site. */
async function pressNext(tabId: number): Promise<boolean | undefined> {
  const url = (await chrome.tabs.get(tabId).catch(() => undefined))?.url;
  const origin = URL.parse(url ?? '')?.origin;
  return inTab(tabId, clickNext, [(origin && (await getNextButtons())[origin]) || null]);
}

/** Call before anything that changes the page or the job. */
async function assertRunning(job: Job): Promise<void> {
  const current = await getJob();
  if (current?.id !== job.id || current.status !== 'running') throw new Stopped();
}

async function progress(job: Job, text: string): Promise<void> {
  await assertRunning(job);
  job.progress = text;
  await saveJob(job);
  await inTab(job.quiz!.tabId, showPanel, [`LocalFlow: ${text}`]).catch(() => {});
}

async function ask(job: Job, stage: 'answer' | 'check'): Promise<void> {
  const quiz = job.quiz!;
  const settings = await getSettings();
  settings.provider = quiz.provider; // Don't switch provider halfway through a run.
  const page = await readPage(quiz.tabId, false);
  if (!page) throw new Error('This page cannot be read.');
  page.questions = quiz.questions;

  const again = stage === 'answer' && quiz.retried === quiz.page;
  const instructions = [
    quiz.instructions,
    stage === 'check' ? checkPrompt(quiz.answers) : '',
    again ? 'Your last reply left a question out. Choose one option number for every question.' : '',
  ].join('\n').trim();
  quiz.codeFiles = page.text.split('Full code shown on the page:').length - 1;
  const { request, redacted, findings, note } = prepareRequest(settings, 'answer', instructions, page);
  quiz.stage = stage;
  job.note = note;
  job.site ||= URL.parse(page.url)?.hostname || 'local page';
  await progress(job, `page ${quiz.page}: ${stage === 'answer' ? 'finding answers' : 'checking answers again'}…`);
  // One log entry per page: the second check sends the same page content.
  if (stage === 'answer' && !again) {
    await addAuditEntry({
      id: `${job.id}-${quiz.page}`,
      time: Date.now(),
      site: job.site,
      provider: request.provider,
      model: request.model,
      redacted,
      findings,
    });
  }
  await ensureOffscreen();
  await assertRunning(job);
  await chrome.runtime.sendMessage({ target: 'offscreen', type: 'CALL', jobId: job.id, request } satisfies Message);
}

async function finish(job: Job, outcome: string): Promise<void> {
  await assertRunning(job);
  const text = [outcome, '', ...job.quiz!.log].join('\n');
  await saveJob({ ...job, status: 'done', text, progress: undefined });
  await hidePanel(job.quiz!.tabId);
  await closeOffscreen();
}

const optionsOnly = (questions: Question[]) => JSON.stringify(questions.map((q) => q.options));
const signature = (questions: Question[]) => JSON.stringify(questions.map((q) => [q.text, q.options]));

/** Waits for the page to show something other than the question set `previous`. */
async function waitForChange(job: Job, previous: string, timeoutMs: number): Promise<Question[]> {
  const tabId = job.quiz!.tabId;
  const end = Date.now() + timeoutMs;
  let last: Question[] | undefined;
  let same = 0;
  while (Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await assertRunning(job);
    try {
      if ((await chrome.tabs.get(tabId)).status !== 'complete') continue;
      const questions = (await inTab(tabId, collectQuestions, [])) ?? [];
      same = last && signature(last) === signature(questions) ? same + 1 : 0;
      last = questions;
    } catch {
      continue; // Mid-navigation.
    }
    // New questions must hold still briefly; a page without any must do so for longer.
    if (last.length ? signature(last) !== previous && same >= 1 : same >= 7) return last;
  }
  if (!last) throw new Error('Lost access to the page. It may have moved to a different website.');
  return last;
}

async function nextPage(job: Job, questions: Question[]): Promise<void> {
  const quiz = job.quiz!;
  if (quiz.page >= MAX_PAGES) return finish(job, `Stopped after ${MAX_PAGES} pages without submitting.`);
  quiz.page += 1;
  quiz.questions = questions;
  quiz.answers = [];
  await ask(job, 'answer');
}

const isNew = (job: Job, questions: Question[]) =>
  questions.length > 0 && !job.quiz!.seen.includes(signature(questions));

/** Presses Next if there is another page, otherwise Submit. */
async function moveOn(job: Job): Promise<void> {
  const quiz = job.quiz!;
  let current = signature((await inTab(quiz.tabId, collectQuestions, [])) ?? []);
  quiz.seen.push(current);

  await assertRunning(job);
  if (await pressNext(quiz.tabId)) {
    await progress(job, 'moving to the next page…');
    const questions = await waitForChange(job, current, 10_000);
    if (isNew(job, questions)) return nextPage(job, questions);
    // No new questions (a review page, or Next did nothing on the last one): try Submit.
    current = signature(questions);
  }

  await assertRunning(job);
  const result = await inTab(quiz.tabId, clickSubmit, []);
  if (!result?.submitted) return finish(job, `Not submitted: ${result?.reason ?? 'the page changed'}.`);

  // Some quizzes submit one question at a time, show feedback, then offer Next.
  await progress(job, 'pressed Submit…');
  const submitted = quiz.questions;
  let pressedNext = false;
  /** A question still waiting for an answer: it can be submitted and nothing is selected. */
  const fresh = async () =>
    !(await inTab(quiz.tabId, isAnswered, [])) && Boolean(await inTab(quiz.tabId, isUntouched, []));
  const another = async (questions: Question[]) => {
    if (!questions.length) return false;
    // After Next, even wording seen before is a new question if it is still waiting for an answer.
    if (pressedNext) return isNew(job, questions) || (await fresh());
    // Without Next, feedback beside the submitted question can change its text, but not its options.
    // True/False questions share options, so an unanswered one counts too.
    return isNew(job, questions) && (optionsOnly(questions) !== optionsOnly(submitted) || (await fresh()));
  };
  // Allow 20 seconds: some sites count down or load slowly before offering the next question.
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await assertRunning(job);
    const questions = await inTab(quiz.tabId, collectQuestions, []).catch(() => undefined);
    if (questions && (await another(questions).catch(() => false))) break;
    if (await pressNext(quiz.tabId).catch(() => false)) {
      pressedNext = true;
      await progress(job, 'moving to the next question…');
      break;
    }
  }
  const questions = await waitForChange(job, current, 6_000);
  if (await another(questions)) return nextPage(job, questions);
  const buttons = (await inTab(quiz.tabId, buttonNames, []).catch(() => undefined)) ?? [];
  await finish(
    job,
    `Pressed Submit. Check the page to confirm it went through.\nNo further question appeared after page ${quiz.page}. Buttons on the page: ${buttons.join(', ') || 'none'}.`,
  );
}

async function handleReply(job: Job, reply: string): Promise<void> {
  const quiz = job.quiz!;
  if (quiz.stage === 'answer') {
    quiz.answers = parseAnswers(reply, quiz.questions);
    // One more try, only when something was left out.
    if (quiz.answers.length < quiz.questions.length && quiz.retried !== quiz.page) {
      quiz.retried = quiz.page;
      return ask(job, 'answer');
    }
    if (quiz.doubleCheck) return ask(job, 'check');
  }

  const second = quiz.stage === 'check' ? parseAnswers(reply, quiz.questions) : [];
  const { answers, changed } = mergeAnswers(quiz.answers, second);
  await progress(job, 'selecting answers…');
  const selected = (await inTab(quiz.tabId, applyAnswers, [answers])) ?? [];
  for (const q of quiz.questions) {
    const answer = selected.includes(q.id) ? answers.find((a) => a.q === q.id) : undefined;
    const missing = answers.some((a) => a.q === q.id) ? 'could not be clicked' : `the model gave no answer. It replied: ${reply.trim().slice(0, 150)} (code viewers read: ${quiz.codeFiles ?? 0})`;
    const chosen = answer ? (answer.text ?? answer.options.map((n) => q.options[n - 1]).join('; ')) : missing;
    const note = changed.includes(q.id) ? ' (changed on second check)' : '';
    quiz.log.push(`Page ${quiz.page}, Q${q.id}: ${chosen}${note}`);
    const options = q.options.map((o, i) => `  ${i + 1}. ${o}`);
    quiz.review.push([`Page ${quiz.page}, Q${q.id}: ${q.text}`, ...options, `  Chosen: ${chosen}`].join('\n'));
  }
  if (selected.length < quiz.questions.length) {
    return finish(job, `Stopped on page ${quiz.page}: some questions could not be answered. Nothing more was pressed.`);
  }
  await moveOn(job);
}

async function guard(job: Job, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof Stopped) return;
    await failQuiz(job, (error as Error).message);
  }
}

export async function failQuiz(job: Job, message: string): Promise<void> {
  const current = await getJob();
  if (current?.id !== job.id || current.status !== 'running') return;
  const error = [message, ...(job.quiz?.log ?? [])].join('\n');
  await saveJob({ ...job, status: 'error', error, progress: undefined });
  // There is no quiz yet if the run failed before finding any questions.
  if (job.quiz) await hidePanel(job.quiz.tabId);
  await closeOffscreen();
}

/** Presses Next past questions that were submitted earlier. Returns the first questions still open. */
async function skipAnswered(job: Job, questions: Question[]): Promise<Question[]> {
  const tabId = job.quiz!.tabId;
  for (let skipped = 0; skipped < MAX_PAGES; skipped++) {
    if (!(await inTab(tabId, isAnswered, []))) return questions;
    await assertRunning(job);
    if (!(await pressNext(tabId))) {
      throw new Error('This question is already answered and there is no Next button to press.');
    }
    await progress(job, 'already answered, pressing Next…');
    questions = await waitForChange(job, signature(questions), 10_000);
    if (!questions.length && !(await inTab(tabId, isAnswered, []))) {
      throw new Error('Pressed Next past an answered question. There are no unanswered questions here.');
    }
  }
  return questions;
}

export function startQuiz(
  job: Job,
  tabId: number,
  provider: ProviderId,
  instructions: string,
  doubleCheck: boolean,
): Promise<void> {
  return guard(job, async () => {
    const found = await inTab(tabId, collectQuestions, []).catch(() => {
      throw new Error('This page cannot be read. Chrome blocks extensions on its own pages and the Web Store.');
    });
    job.quiz = { tabId, provider, instructions, doubleCheck, page: 1, stage: 'answer', questions: [], answers: [], seen: [], log: [], review: [] };
    const questions = await skipAnswered(job, found ?? []);
    if (!questions.length) throw new Error('No questions found on this page.');
    job.quiz.questions = questions;
    await ask(job, 'answer');
  });
}

export function continueQuiz(job: Job, reply: string): Promise<void> {
  return guard(job, () => handleReply(job, reply));
}
