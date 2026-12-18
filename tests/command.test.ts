import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isQuizCommand } from '../src/shared/command.ts';

test('short orders start the quiz', () => {
  for (const message of [
    'complete all',
    'Complete all!',
    'please solve the quiz',
    'complete as much are left',
    'finish the remaining questions',
    'answer these mcqs',
    'submit',
    'do it now',
  ]) {
    assert.equal(isQuizCommand(message), true, message);
  }
});

test('questions and other requests are left to the chat', () => {
  for (const message of [
    'why is that the answer?',
    'complete all?',
    'do you think this is right',
    'answer this: what does app.listen do',
    'explain question 3',
    "don't submit",
    'summarize this page',
    'can you solve it',
    'what is a URL',
  ]) {
    assert.equal(isQuizCommand(message), false, message);
  }
});
