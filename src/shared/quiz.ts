import type { Answer, Question } from './types.ts';

export const QUIZ_PROMPT = [
  'Answer the questions listed in the page content.',
  'Reply with only a JSON array and no other text, like [{"q":1,"options":[2]},{"q":2,"options":[1,3]}].',
  '"q" is the question number and "options" holds option numbers.',
  'Give exactly one option unless the question says several may be chosen, then give every correct one.',
  'For a question marked "type the answer", reply {"q":3,"text":"Paris"} instead, with only the exact text to type.',
  'Answer every question, picking the most likely option even if you are unsure.',
  'Always reply in that form, even when an option itself looks like [] or JSON: give its option number.',
].join(' ');

export function formatQuestions(questions: Question[]): string {
  return questions
    .map((q) =>
      [
        `Question ${q.id}${q.multiple ? ' (several may be chosen)' : q.cards ? ' (one or several may be correct, as the question asks)' : q.typed ? ' (type the answer)' : ''}: ${q.text}`,
        ...q.options.map((o, i) => `  option ${i + 1}: ${o}`),
      ].join('\n'),
    )
    .join('\n\n');
}

/** Reads the model's reply, keeping only answers that fit the questions that were asked. */
export function parseAnswers(reply: string, questions: Question[]): Answer[] {
  let data: unknown;
  try {
    data = JSON.parse(reply.slice(reply.indexOf('['), reply.lastIndexOf(']') + 1));
  } catch {
    throw new Error('The model did not reply in the expected format. Try again or use another model.');
  }
  if (!Array.isArray(data)) return [];

  const answers = new Map<number, Answer>();
  for (const item of data) {
    const question = questions.find((q) => q.id === item?.q);
    if (!question) continue;
    if (question.typed) {
      const text = typeof item.text === 'number' ? String(item.text) : typeof item.text === 'string' ? item.text.trim() : '';
      // Never type a redaction placeholder into the page.
      if (text && !text.includes('[REDACTED_')) {
        answers.set(question.id, { q: question.id, options: [], text: text.slice(0, 2000) });
      }
      continue;
    }
    if (!Array.isArray(item.options)) continue;
    // Models sometimes quote the number, or write out the option instead.
    const numbers = (item.options as unknown[]).map((value) => {
      if (typeof value !== 'string') return value as number;
      return /^\d+$/.test(value.trim()) ? Number(value) : question.options.indexOf(value.trim()) + 1;
    });
    const options = [...new Set(numbers)].filter(
      (n) => Number.isInteger(n) && n >= 1 && n <= question.options.length,
    );
    if (options.length === 0 || (!question.multiple && !question.cards && options.length > 1)) continue;
    answers.set(question.id, { q: question.id, options });
  }
  return [...answers.values()];
}

export function checkPrompt(answers: Answer[]): string {
  const proposed = JSON.stringify(answers);
  return (
    `A first attempt gave these answers: ${proposed}. It may contain mistakes. ` +
    'Solve every question again carefully and reply with the complete, corrected JSON array.'
  );
}

/** The second check wins; a question it skipped keeps its first answer. */
export function mergeAnswers(first: Answer[], second: Answer[]): { answers: Answer[]; changed: number[] } {
  const merged = new Map(first.map((a) => [a.q, a]));
  const changed: number[] = [];
  const key = (a: Answer) => a.text?.toLowerCase() ?? [...a.options].sort((x, y) => x - y).join();
  for (const answer of second) {
    const before = merged.get(answer.q);
    if (before && key(before) !== key(answer)) changed.push(answer.q);
    merged.set(answer.q, answer);
  }
  return { answers: [...merged.values()], changed };
}
