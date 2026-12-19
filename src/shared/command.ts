// Works out whether a typed or spoken message is an order, or a question for the chat.
// It is strict on purpose: an order to do the quiz can end in a submission that can't be undone,
// so every word of the message must belong to an order. Anything else is left to the chat.

export type Command =
  /** `auto` means the words asked for the page to be filled in, whatever mode is selected. */
  | { kind: 'quiz'; auto: boolean }
  | { kind: 'stop' | 'snip' | 'insert' | 'summarize' | 'extract' | 'auto-mode' | 'manual-mode' };

const VERBS = 'complete|solve|finish|attempt|answer|submit|do|start|begin|run|take|clear|fill|tick|select|click|mark|choose';

/** Words asking for the page to be worked, not just answered. */
const AUTO =
  /\b(auto|automatic|automatically|automate|automated|automation|one by one|submit|fill|tick|select|click|mark|on your own|by yourself|by your own|by itself)\b/;

const OTHER_WORDS =
  'all|the|this|these|that|my|every|each|whole|entire|full|remaining|rest|of|quiz|test|exam|assessment|assignment|form|' +
  'mcqs?|questions?|practice|them|it|ones?|left|now|please|and|then|also|by|on|own|your|yourself|itself|for|me|page|pages|' +
  'here|correct|correctly|right|answers|options?|with|mode|quickly|fast|fully|everything|way|till|until|end|last|as|many|much|' +
  'are|there|is|which|auto|automatic|automatically|automate|automated|automation';

const ORDER_WORD = new RegExp(`^(?:${VERBS}|${OTHER_WORDS})$`);
const OPENING = new RegExp(`^(?:${VERBS}|all|one|every|whole|entire|on|by|auto|automatic|automatically|automate|automation)\\b`);
const VERB = new RegExp(`\\b(?:${VERBS})\\b`);

/** `spoken` allows "can you …", which typed is more likely a real question. */
export function readCommand(message: string, spoken = false): Command | undefined {
  let text = message.trim().toLowerCase().replaceAll('’', "'");
  if (spoken) {
    const asked = /^(?:can|could|will|would) you\s+/;
    if (asked.test(text)) text = text.replace(asked, '').replace(/\?+$/, '');
  }
  if (text.includes('?')) return;
  text = text
    .replace(/[.,!;:-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:ok|okay|hey|hi|so|please|pls|kindly|now|just|then|go ahead and|go ahead|lets|let's|i want you to|i need you to) )+/, '')
    .replace(/ please$/, '')
    .replace(/^go through\b/, 'solve')
    .replace(/^get (?:it|this|them|all|everything) done\b/, 'complete all');
  if (/\b(?:don't|dont|do not|not|never|without|no)\b/.test(text)) return;

  if (/^(?:stop|cancel|abort|halt)(?: (?:it|this|that|now|everything|automation|the (?:quiz|task|automation|run)))?$/.test(text)) {
    return { kind: 'stop' };
  }
  if (/^(?:take a )?snip(?: and solve| this)?$/.test(text)) return { kind: 'snip' };
  // "code" or "editor" must be said, so "put it there" stays a question.
  if (/^(?:insert|paste|put)(?: (?:the|this|that|my))? (?:code(?: (?:in|into)(?: the)? editor)?|(?:it )?(?:in|into)(?: the)? editor)$/.test(text)) {
    return { kind: 'insert' };
  }
  if (/^(?:summari[sz]e(?: (?:this|the))?(?: page)?|(?:give me )?a summary(?: of (?:this|the) page)?)$/.test(text)) {
    return { kind: 'summarize' };
  }
  if (/^(?:(?:get|show|extract|give me) )?(?:the )?key data$/.test(text)) return { kind: 'extract' };
  const mode = text.match(/^(?:(?:switch|change) to |use |turn on )?(auto|automatic|manual) mode(?: on)?$/)?.[1];
  if (mode) return { kind: mode === 'manual' ? 'manual-mode' : 'auto-mode' };

  if (!OPENING.test(text) || !text.split(' ').every((word) => ORDER_WORD.test(word))) return;
  const auto = AUTO.test(text);
  if (!auto && !VERB.test(text)) return;
  return { kind: 'quiz', auto };
}

export function isQuizCommand(message: string): boolean {
  return readCommand(message)?.kind === 'quiz';
}
