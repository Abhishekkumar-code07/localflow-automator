/**
 * Is this message an order to do the quiz, as opposed to a question about something?
 * Deliberately strict: in Automatic mode an order ends in a submission that can't be undone,
 * so the whole message has to be a short command.
 */
export function isQuizCommand(message: string): boolean {
  const filler = 'all|the|this|these|my|remaining|rest|of|quiz|test|mcqs?|questions?|practice|them|it|ones|left|now';
  const trailing = 'please|as (?:many|much)(?: as)?(?: are)?(?: left)?|that are left|which are left';
  const command = new RegExp(
    `^(?:(?:please|pls|now)\\s+)*(?:complete|solve|finish|attempt|answer|submit|do)(?:\\s+(?:${filler}|${trailing}))*\\s*[.!]*$`,
    'i',
  );
  return command.test(message.trim());
}
