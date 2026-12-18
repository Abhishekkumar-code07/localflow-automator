/** Waiting a few seconds helps with a per-minute limit, never with a daily one. */
export function isLongLimit(message: string): boolean {
  return /per day|\((?:RPD|TPD)\)|PerDay|try again in \d+[hm]/i.test(message);
}

export function explainLimit(message: string): string {
  const wait = message.match(/try again in ((?:\d+h)?(?:\d+m)?(?:[\d.]+s)?)/i)?.[1];
  return `Your free limit for this model is used up${wait ? ` (try again in ${wait})` : ''}. Switch provider or model in Settings to carry on. Gemini Nano has no limit.`;
}
