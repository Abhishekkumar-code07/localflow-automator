import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readCommand } from '../src/shared/command.ts';
import { codeInReply } from '../src/shared/reply-code.ts';

const said = (text: string) => readCommand(text, true);

test('words asking for the page to be worked turn on automatic', () => {
  for (const text of [
    'answer all one by one',
    'Automatically solve all the questions.',
    'complete the whole quiz and submit it',
    'can you fill all the answers?',
    'tick the correct options',
    'all one by one',
    'start automation',
    'okay solve everything on your own',
  ]) {
    assert.deepEqual(said(text), { kind: 'quiz', auto: true }, text);
  }
});

test('other orders keep the selected mode', () => {
  for (const text of ['complete all', 'can you solve these questions', 'go through all the questions', 'get it done', 'start the quiz']) {
    assert.deepEqual(said(text), { kind: 'quiz', auto: false }, text);
  }
});

test('the other controls can be spoken', () => {
  const kinds = {
    'Stop.': 'stop',
    'cancel the automation': 'stop',
    'snip and solve': 'snip',
    'please summarize this page': 'summarize',
    'show the key data': 'extract',
    'switch to automatic mode': 'auto-mode',
    'manual mode': 'manual-mode',
  };
  for (const [text, kind] of Object.entries(kinds)) assert.equal(said(text)?.kind, kind, text);
});

test('questions and refusals never start anything', () => {
  for (const text of [
    'how do I answer all of these',
    'did you answer all the questions',
    'are all the answers correct',
    'the answer',
    "don't submit the quiz",
    'answer all without submitting',
    'answer question two about France',
    'what happens if I stop',
    'stop words in search engines',
    'what is automation',
  ]) {
    assert.equal(said(text), undefined, text);
  }
});

test('inserting code can be ordered, but asking for code cannot insert', () => {
  for (const text of ['insert the code', 'paste the code into the editor', 'put it in the editor']) {
    assert.equal(said(text)?.kind, 'insert', text);
  }
  for (const text of ['write the code', 'write the code for this', 'insert a node in a heap', 'put it there']) {
    assert.equal(said(text), undefined, text);
  }
});

test('only real code is taken from a reply', () => {
  assert.equal(codeInReply('Here:\n```cpp\nint x = 1;\n```\nDone.'), 'int x = 1;');
  assert.equal(codeInReply('#include <vector>\nclass solution {};'), '#include <vector>\nclass solution {};');
  assert.equal(codeInReply('The answer is option 2, because every parent is larger.'), undefined);
  assert.equal(codeInReply('Class members are private by default.'), undefined);
});
