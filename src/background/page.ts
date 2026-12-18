import { readCode } from '../content/code.ts';
import { scrapePage } from '../content/scraper.ts';
import type { PageData } from '../shared/types.ts';

/** The page's text, with the complete contents of any code viewers put first. */
export async function readPage(tabId: number, includeForms: boolean): Promise<PageData | undefined> {
  const [injection] = await chrome.scripting.executeScript({
    target: { tabId },
    func: scrapePage,
    args: [includeForms],
  });
  const page = injection?.result;
  if (!page) return undefined;

  const code = await chrome.scripting
    .executeScript({ target: { tabId }, func: readCode, world: 'MAIN' })
    .then(([result]) => result?.result ?? [])
    .catch(() => []);
  // First, so that shortening a long page never cuts the code off.
  if (code.length) page.text = [...code.map((c) => `Full code shown on the page:\n${c}`), page.text].join('\n\n');
  return page;
}
