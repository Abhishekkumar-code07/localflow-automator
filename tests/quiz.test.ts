import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeAnswers, parseAnswers } from '../src/shared/quiz.ts';
import type { Question } from '../src/shared/types.ts';

const questions: Question[] = [
  { id: 1, multiple: false, text: 'One?', options: ['a', 'b'] },
  { id: 2, multiple: true, text: 'Many?', options: ['a', 'b', 'c'] },
];

test('reads answers, even inside a code fence', () => {
  const reply = '```json\n[{"q":1,"options":[2]},{"q":2,"options":[1,3]}]\n```';
  assert.deepEqual(parseAnswers(reply, questions), [
    { q: 1, options: [2] },
    { q: 2, options: [1, 3] },
  ]);
});

test('drops answers that do not fit the question', () => {
  const reply = '[{"q":1,"options":[1,2]},{"q":2,"options":[9]},{"q":7,"options":[1]},{"q":1}]';
  assert.deepEqual(parseAnswers(reply, questions), []);
});

test('rejects a reply that is not JSON', () => {
  assert.throws(() => parseAnswers('The answer is B.', questions), /expected format/);
});

test('second check wins, and skipped questions keep the first answer', () => {
  const first = [{ q: 1, options: [1] }, { q: 2, options: [3, 1] }, { q: 3, options: [2] }];
  const second = [{ q: 1, options: [2] }, { q: 2, options: [1, 3] }];
  assert.deepEqual(mergeAnswers(first, second), {
    answers: [{ q: 1, options: [2] }, { q: 2, options: [1, 3] }, { q: 3, options: [2] }],
    changed: [1],
  });
});

test('typed answers accept text and numbers, but not placeholders or blanks', () => {
  const typed: Question[] = [1, 2, 3, 4].map((id) => ({ id, multiple: false, typed: true, text: 'Q', options: [] }));
  const reply = '[{"q":1,"text":" Paris "},{"q":2,"text":42},{"q":3,"text":"[REDACTED_PHONE]"},{"q":4,"text":""}]';
  assert.deepEqual(parseAnswers(reply, typed), [
    { q: 1, options: [], text: 'Paris' },
    { q: 2, options: [], text: '42' },
  ]);
});

test('accepts options given as text or quoted numbers', () => {
  const questions = [{ id: 1, multiple: false, text: 'Body?', options: ['[]', 'undefined'] }];
  const expected = [{ q: 1, options: [1] }];
  assert.deepEqual(parseAnswers('[{"q":1,"options":["[]"]}]', questions), expected);
  assert.deepEqual(parseAnswers('[{"q":1,"options":["1"]}]', questions), expected);
});

test('styled option cards may have several correct answers, plain single choice may not', () => {
  const cards: Question[] = [
    { id: 1, multiple: false, cards: true, text: 'Which are true?', options: ['a', 'b', 'c', 'd'] },
    { id: 2, multiple: false, text: 'One?', options: ['a', 'b', 'c'] },
  ];
  assert.deepEqual(parseAnswers('[{"q":1,"options":[1,2,3]},{"q":2,"options":[1,2]}]', cards), [{ q: 1, options: [1, 2, 3] }]);
});
