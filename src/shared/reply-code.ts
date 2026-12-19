// Finds the code in a model's reply, so it can be put into the page's editor.

/** The longest ``` block, or the whole reply if it is plainly code. Undefined if there is none. */
export function codeInReply(reply: string): string | undefined {
  const blocks = [...reply.matchAll(/```[^\n`]*\n([\s\S]*?)(?:```|$)/g)].map((match) => match[1].replace(/\s+$/, ''));
  if (blocks.length) return blocks.sort((a, b) => b.length - a.length)[0] || undefined;
  const text = reply.trim();
  // Unfenced replies count only when they open like a program, so an explanation is never inserted.
  const opening = /^(#include\b|#!|using namespace\b|import [\w{*.]|from \w[\w.]* import\b|package \w|(public |export )?(class|interface) \w+[^.?!]*[{:(]|def \w+\(|(async )?function \w*\(|(const|let|var) \w+ ?=|SELECT\b[\s\S]*\bFROM\b|<!DOCTYPE|<html)/;
  return opening.test(text) ? text : undefined;
}
