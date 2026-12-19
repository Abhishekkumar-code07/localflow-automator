import type { Rect } from '../shared/snip.ts';

// Each function here is injected with chrome.scripting.executeScript({ func }).
// Chrome serializes it, so it must not use anything declared outside its own body.

/** Lets the user drag a box, then reports it to the extension. Esc or right-click cancels. */
export function selectArea(warning: string): void {
  document.getElementById('localflow-snip')?.remove();
  document.getElementById('localflow-answer')?.remove(); // So an old answer isn't in the picture.
  const shade = document.createElement('div');
  shade.id = 'localflow-snip';
  shade.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;touch-action:none;user-select:none';
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;border:2px solid #4cc2a2;box-shadow:0 0 0 9999px #0006;display:none';
  const hint = document.createElement('div');
  hint.textContent = `Drag around the question. Esc to cancel.${warning ? ` ${warning}` : ''}`;
  hint.style.cssText =
    'position:absolute;left:50%;top:16px;transform:translateX(-50%);max-width:90%;padding:8px 14px;border-radius:8px;' +
    'background:#eefaf6;color:#1d2b27;border:1px solid #b9d8ce;font:14px system-ui';
  shade.append(box, hint);

  let start: { x: number; y: number } | undefined;
  const area = (event: PointerEvent) => ({
    x: Math.min(start!.x, event.clientX),
    y: Math.min(start!.y, event.clientY),
    width: Math.abs(event.clientX - start!.x),
    height: Math.abs(event.clientY - start!.y),
  });
  const close = () => {
    removeEventListener('keydown', onKey, true);
    shade.remove();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };
  addEventListener('keydown', onKey, true);
  shade.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    close();
  });
  // Keep the page underneath from reacting.
  shade.addEventListener('click', (event) => event.stopPropagation());
  shade.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    start = { x: event.clientX, y: event.clientY };
    shade.setPointerCapture(event.pointerId);
    box.style.display = 'block';
    hint.style.display = 'none';
  });
  shade.addEventListener('pointermove', (event) => {
    if (!start) return;
    const { x, y, width, height } = area(event);
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
  });
  shade.addEventListener('pointerup', (event) => {
    if (!start) return;
    const rect: Rect = area(event);
    close();
    if (rect.width < 10 || rect.height < 10) return; // A click, not a drag.
    // Two frames, so the shading is gone before the screenshot is taken.
    requestAnimationFrame(() =>
      requestAnimationFrame(
        () => void chrome.runtime.sendMessage({ target: 'background', type: 'SNIPPED', rect, viewportWidth: innerWidth }),
      ),
    );
  });
  document.documentElement.append(shade);
}

/** A card on the page with the answer to a snip. */
export function showAnswer(text: string): void {
  document.getElementById('localflow-answer')?.remove();
  const host = document.createElement('div');
  host.id = 'localflow-answer';
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647';
  // A shadow root keeps the page's styles out.
  const root = host.attachShadow({ mode: 'open' });
  const card = document.createElement('div');
  card.style.cssText =
    'width:340px;max-width:calc(100vw - 32px);padding:12px;border-radius:8px;background:#eefaf6;color:#1d2b27;' +
    'border:1px solid #b9d8ce;box-shadow:0 2px 12px #0003;font:14px/1.45 system-ui';
  const body = document.createElement('div');
  body.style.cssText = 'max-height:50vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:10px';
  body.textContent = text;
  const button = (label: string, action: (self: HTMLButtonElement) => void) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.style.cssText =
      'margin-right:8px;padding:4px 12px;cursor:pointer;background:#fff;color:#1d2b27;border:1px solid #b9d8ce;border-radius:4px';
    element.addEventListener('click', () => action(element));
    return element;
  };
  // Dragged by its top bar only, so the answer itself can still be selected.
  const bar = document.createElement('div');
  bar.textContent = '⠿ LocalFlow answer';
  bar.title = 'Drag to move';
  bar.style.cssText = 'cursor:move;touch-action:none;user-select:none;font-weight:600;margin-bottom:8px';
  card.append(
    bar,
    body,
    button('Copy', (self) => void navigator.clipboard.writeText(text).then(() => (self.textContent = 'Copied'))),
    button('Close', () => host.remove()),
  );
  root.append(card);
  host.addEventListener('click', (event) => event.stopPropagation());
  document.documentElement.append(host);

  // Kept for the tab, so the next answer appears where this one was left.
  const KEY = 'localflow-answer';
  /** Moves to a position, keeping the whole card on screen. */
  const place = (x: number, y: number) => {
    host.style.left = `${Math.max(0, Math.min(x, innerWidth - host.offsetWidth))}px`;
    host.style.top = `${Math.max(0, Math.min(y, innerHeight - host.offsetHeight))}px`;
    host.style.right = 'auto';
    host.style.bottom = 'auto';
  };
  const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { x: number; y: number } | null;
  if (saved) place(saved.x, saved.y);

  let grip: { x: number; y: number } | undefined;
  bar.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const { left, top } = host.getBoundingClientRect();
    grip = { x: event.clientX - left, y: event.clientY - top };
    bar.setPointerCapture(event.pointerId);
  });
  bar.addEventListener('pointermove', (event) => {
    if (grip) place(event.clientX - grip.x, event.clientY - grip.y);
  });
  bar.addEventListener('pointerup', () => {
    if (!grip) return;
    grip = undefined;
    const { left, top } = host.getBoundingClientRect();
    sessionStorage.setItem(KEY, JSON.stringify({ x: left, y: top }));
  });
}
