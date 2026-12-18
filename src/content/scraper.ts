import type { PageData } from '../shared/types.ts';

/**
 * Injected into the active tab with chrome.scripting.executeScript({ func }).
 * Chrome serializes the function, so it must not use anything declared outside its body.
 */
export function scrapePage(includeForms: boolean): PageData {
  const fields: PageData['fields'] = [];

  if (includeForms) {
    const skippedTypes = ['password', 'hidden', 'file', 'submit', 'button', 'reset', 'image'];
    const sensitive = /password|passwd|\bpwd\b|otp|one-time|cvv|cvc|cc-|card.?number|\bpin\b|secret|token|ssn/i;
    const controls = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input, textarea, select',
    );
    for (const control of controls) {
      if (fields.length >= 200) break;
      if (skippedTypes.includes(control.type)) continue;
      if ((control.type === 'checkbox' || control.type === 'radio') && !(control as HTMLInputElement).checked) continue;
      if (!control.checkVisibility()) continue;
      const label = (
        control.labels?.[0]?.innerText ||
        control.getAttribute('aria-label') ||
        control.getAttribute('placeholder') ||
        control.name ||
        control.id ||
        control.type
      ).trim();
      const hints = `${label} ${control.name} ${control.id} ${control.getAttribute('autocomplete') ?? ''}`;
      if (sensitive.test(hints)) continue;
      const value = control instanceof HTMLSelectElement
        ? [...control.selectedOptions].map((o) => o.text).join(', ')
        : control.value;
      if (value.trim()) fields.push({ label: label.slice(0, 120), value: value.trim().slice(0, 2000) });
    }
  }

  return {
    title: document.title,
    url: location.href,
    text: (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim(),
    fields,
  };
}
