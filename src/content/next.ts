// Injected with chrome.scripting.executeScript({ func }), so it must be self-contained.

/** The user clicks the site's Next button once, so Automatic mode can find it later. The click does not reach the page. */
export function pickNextButton(): void {
  document.getElementById('localflow-pick')?.remove();
  const banner = document.createElement('div');
  banner.id = 'localflow-pick';
  banner.textContent = 'Click this site\'s "Next" button once. Nothing will be pressed. Esc to cancel.';
  banner.style.cssText =
    'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;max-width:90%;padding:8px 14px;' +
    'border-radius:8px;background:#eefaf6;color:#1d2b27;border:1px solid #b9d8ce;box-shadow:0 2px 12px #0003;font:14px system-ui';

  const textOf = (el: HTMLElement) =>
    (el.innerText || (el as HTMLInputElement).value || el.getAttribute('aria-label') || '').trim();
  const pathTo = (el: Element) => {
    if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
    const parts: string[] = [];
    for (let node: Element | null = el; node && node !== document.documentElement; node = node.parentElement) {
      let n = 1;
      for (let s = node.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === node.tagName) n++;
      parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${n})`);
    }
    return parts.join(' > ');
  };

  const events = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown'] as const;
  const handle = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type !== 'click' && event.type !== 'keydown') return;
    if (event.type === 'click') {
      const target = event.target as HTMLElement;
      if (target === banner) return;
      const el = target.closest<HTMLElement>('button, a, input, [role=button]') ?? target;
      const text = textOf(el).slice(0, 80);
      // Pressing one of these again and again could end or wipe an attempt.
      if (/submit|finish|end (test|exam|quiz|attempt)|reset|restart|clear|quit|exit|delete|log ?out/i.test(text)) {
        banner.textContent = `"${text.slice(0, 30)}" does not look like a Next button. Click Next, or press Esc.`;
        return;
      }
      void chrome.runtime.sendMessage({ target: 'background', type: 'NEXT_PICKED', button: { selector: pathTo(el), text } });
      banner.textContent = 'Saved for this site.';
    }
    for (const name of events) removeEventListener(name, handle, true);
    setTimeout(() => banner.remove(), event.type === 'click' ? 1500 : 0);
  };
  for (const name of events) addEventListener(name, handle, true);
  document.documentElement.append(banner);
}
