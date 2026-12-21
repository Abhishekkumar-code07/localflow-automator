import type { Answer, NextButton, Question } from '../shared/types.ts';

// Each function here is injected with chrome.scripting.executeScript({ func }).
// Chrome serializes it, so it must not use anything declared outside its own body.

/** Finds choice, dropdown and typed-answer questions and tags their controls so they can be found again. */
export function collectQuestions(): Question[] {
  for (const el of document.querySelectorAll<HTMLElement>('[data-localflow]')) {
    el.style.outline = ''; // Sites that reuse elements would carry our highlight to the next question.
    el.removeAttribute('data-localflow');
  }

  const selector = 'input[type=radio], input[type=checkbox], [role=radio], [role=checkbox]';
  const labelsOf = (el: Element) => [...((el as HTMLInputElement).labels ?? [])];
  const controls = [...document.querySelectorAll<HTMLElement>(selector)].filter(
    (el) =>
      !el.matches(':disabled, [aria-disabled="true"]') &&
      // Styled quizzes often hide the real input and show only its label.
      [el, ...labelsOf(el)].some((x) => x.checkVisibility()),
  );

  const groups = new Map<unknown, HTMLElement[]>();
  const forms = [...document.forms];
  for (const el of controls) {
    const input = el as HTMLInputElement;
    const isRadio = input.type === 'radio' || el.getAttribute('role') === 'radio';
    const container = el.closest(isRadio ? '[role=radiogroup], fieldset' : 'fieldset, [role=group], [role=list]');
    const named = input.name ? `${forms.indexOf(input.form!)}:${input.name}` : undefined;
    const fallback = el.parentElement?.parentElement;
    const key = (isRadio ? (named ?? container) : (container ?? named)) ?? fallback;
    groups.set(key, [...(groups.get(key) ?? []), el]);
  }

  const textOf = (el: HTMLElement) =>
    (
      labelsOf(el)[0]?.innerText ||
      el.getAttribute('aria-label') ||
      el.getAttribute('data-value') ||
      el.innerText ||
      el.parentElement?.innerText ||
      (el as HTMLInputElement).value ||
      ''
    ).trim();

  // Boxes to type an answer into. Ones already filled in are left alone.
  const personal = /^(your\s+)?((full|first|last)\s+)?name\s*[:*]*$|e-?mail|phone|mobile|roll\s*(no|number)|student id|password|search|captcha|\botp\b/i;
  const boxes = [
    ...document.querySelectorAll<HTMLInputElement>('input:not([type]), input[type=text], input[type=number], textarea'),
  ].filter(
    (el) =>
      el.checkVisibility() &&
      !el.matches(':disabled, :read-only') &&
      !el.value.trim() &&
      // Code viewers keep a hidden text box inside, which is not an answer field.
      !el.closest('header, nav, footer, [role=search], .ace_editor, .monaco-editor, .CodeMirror, .cm-editor') &&
      (el.getAttribute('autocomplete') ?? 'off') === 'off' &&
      !personal.test((labelsOf(el)[0]?.innerText || el.getAttribute('aria-label') || el.placeholder || el.name).trim()),
  );
  // Dropdowns. One the user has already moved off its starting choice is left alone.
  const realOptions = (el: HTMLSelectElement) => [...el.options].filter((o) => !o.disabled && o.value !== '');
  const dropdowns = [...document.querySelectorAll('select')].filter(
    (el) =>
      el.checkVisibility() &&
      !el.disabled &&
      realOptions(el).length > 1 &&
      !el.closest('header, nav, footer, [role=search]') &&
      (el.getAttribute('autocomplete') ?? 'off') === 'off' &&
      !personal.test((labelsOf(el)[0]?.firstChild?.textContent || el.getAttribute('aria-label') || el.name).trim()) &&
      [...el.options].every((o) => o.selected === o.defaultSelected || (!el.multiple && !el.querySelector('[selected]') && o.index === 0)),
  );
  // Options drawn as styled boxes with no real input.
  const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="multimedia-option-container"]')].filter(
    (el) => el.checkVisibility() && !el.querySelector(selector),
  );
  // Cards are wrapped to varying depths, so group them by the nearest block holding more than one.
  const cardGroups = new Map<unknown, HTMLElement[]>();
  for (const card of cards) {
    let key = card.parentElement;
    while (key && cards.filter((c) => key!.contains(c)).length < 2) key = key.parentElement;
    cardGroups.set(key, [...(cardGroups.get(key) ?? []), card]);
  }
  const answerable: HTMLElement[] = [...controls, ...boxes, ...dropdowns, ...cards];

  const found: HTMLElement[][] = [
    // A single checkbox is usually "I agree", not a question.
    ...[...groups.values(), ...cardGroups.values()].filter((g) => g.length > 1),
    ...[...boxes, ...dropdowns].map((box) => [box as HTMLElement]),
  ].sort((a, b) => (a[0].compareDocumentPosition(b[0]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

  const questions: Question[] = [];
  for (const options of found.slice(0, 100)) {
    const id = questions.length + 1;
    const typed = boxes.includes(options[0] as HTMLInputElement);
    const select = dropdowns.find((d) => d === options[0]);
    const texts = typed ? [] : select ? realOptions(select).map((o) => o.text.trim()) : options.map(textOf);
    // A dropdown's own entries are part of innerText, so they are removed from the surrounding question.
    const listed = select ? [...select.options].map((o) => o.text.trim()) : texts;
    const without = (value: string) => listed.reduce((all, t) => all.replace(t, ''), value).trim();

    let node = options[0].parentElement!;
    while (!options.every((o) => node.contains(o))) node = node.parentElement!;
    // Climb until there is some text besides the options, without reaching into another question.
    while (node.parentElement && node.parentElement !== document.body) {
      const rest = without(node.innerText);
      if (rest.length >= 8) break;
      const parent = node.parentElement;
      if (answerable.some((o) => parent.contains(o) && !options.includes(o))) break;
      node = node.parentElement;
    }
    const labelledBy = options[0].closest('[aria-labelledby]')?.getAttribute('aria-labelledby') ?? '';
    const heading = labelledBy.split(' ').map((ref) => document.getElementById(ref)?.innerText ?? '').join(' ').trim();
    // A lone box may have its question in its label rather than around it.
    const label = typed || select ? without(labelsOf(options[0])[0]?.innerText ?? options[0].getAttribute('aria-label') ?? '') : '';
    let own = select ? without(node.innerText) : node.innerText.trim();
    if (!own.includes(label.trim())) own = `${label}\n${own}`.trim();
    if (typed && !own) own = (options[0] as HTMLInputElement).placeholder;

    options.forEach((el, i) => el.setAttribute('data-localflow', `${id}:${i + 1}`));
    const input = options[0] as HTMLInputElement;
    questions.push({
      id,
      multiple: input.type === 'checkbox' || options[0].getAttribute('role') === 'checkbox' || Boolean(select?.multiple),
      ...(options[0].matches('[data-testid="multimedia-option-container"]') ? { cards: true } : {}),
      ...(typed ? { typed: true } : {}),
      text: (own.includes(heading) ? own : `${heading}\n${own}`).slice(0, 1500),
      options: texts.map((t) => t.slice(0, 300)),
    });
  }
  // Several blanks in one sentence share their text, so number them.
  const texts = questions.map((q) => q.text);
  questions.forEach((q, i) => {
    if (texts.filter((t) => t === texts[i]).length > 1) {
      q.text += ` (blank ${texts.slice(0, i + 1).filter((t) => t === texts[i]).length})`;
    }
  });
  return questions;
}

/** Ticks options or types answers, and returns the question numbers that really ended up selected. */
export async function applyAnswers(answers: Answer[]): Promise<number[]> {
  const isOn = (el: Element) => el.matches(':checked') || el.getAttribute('aria-checked') === 'true';
  const optionsOf = (q: number) => [...document.querySelectorAll<HTMLElement>(`[data-localflow^="${q}:"]`)];
  const wanted = (el: Element, options: number[]) => options.includes(Number(el.getAttribute('data-localflow')!.split(':')[1]));

  // Option cards have no checked state, and the page may redraw them or style an outer wrapper.
  // So they are tracked by position, and a click counts only if the card visibly changes.
  const CARD = '[data-testid="multimedia-option-container"]';
  const cardAt = (i: number) => document.querySelectorAll<HTMLElement>(CARD)[i];
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const look = (card: Element) => {
    const nodes = [card, ...card.querySelectorAll('*')];
    // Include the wrappers that belong to this card only.
    for (let p = card.parentElement; p && p.querySelectorAll(CARD).length === 1; p = p.parentElement) nodes.push(p);
    return nodes
      .map((x) => {
        const styles = ['', '::before', '::after'].map((part) => {
          const c = getComputedStyle(x, part || null);
          return [c.color, c.backgroundColor, c.borderColor, c.backgroundImage, c.boxShadow, c.content].join();
        });
        return [x.getAttribute('class'), x.getAttribute('aria-checked'), ...styles].join();
      })
      .join('|');
  };
  const cardsDone = new Set<number>();
  const cardQuestions = new Set<number>();

  for (const { q, options } of answers) {
    const tagged = optionsOf(q);
    if (!tagged[0]?.matches(CARD)) continue;
    cardQuestions.add(q);
    const everyCard = [...document.querySelectorAll(CARD)];
    const places = tagged.map((el) => ({ at: everyCard.indexOf(el), tag: el.getAttribute('data-localflow')! }));
    for (const { at } of places) cardAt(at)?.removeAttribute('data-localflow-on');
    const picks = options.map((n) => places.find((p) => Number(p.tag.split(':')[1]) === n)).filter((p) => p !== undefined);
    if (picks.length === 0) continue;
    // Selecting another option first means a single target visibly changes even if it was already selected.
    // With several answers each card is pressed in turn, and each must visibly change.
    if (picks.length === 1) {
      cardAt(places.find((p) => p !== picks[0])!.at).click();
      await pause(300);
    }
    const chosen: number[] = [];
    for (const pick of picks) {
      const before = look(cardAt(pick.at));
      cardAt(pick.at).click();
      await pause(500);
      if (Boolean(cardAt(pick.at)) && look(cardAt(pick.at)) !== before) chosen.push(pick.at);
    }

    for (const { at, tag } of places) cardAt(at)?.setAttribute('data-localflow', tag);
    for (const at of chosen) {
      cardAt(at).setAttribute('data-localflow-on', '');
      cardAt(at).style.outline = '3px solid #4cc2a2';
    }
    if (chosen.length === picks.length) cardsDone.add(q);
  }

  for (const { q, options, text } of answers) {
    if (cardQuestions.has(q)) continue;
    for (const el of optionsOf(q)) {
      el.removeAttribute('data-localflow-on');
      if (el instanceof HTMLSelectElement) {
        const real = [...el.options].filter((o) => !o.disabled && o.value !== '');
        if (el.multiple) real.forEach((o, i) => (o.selected = options.includes(i + 1)));
        else if (real[options[0] - 1]) el.selectedIndex = real[options[0] - 1].index;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        continue;
      }
      if (text !== undefined) {
        const box = el as HTMLInputElement;
        const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        // The native setter plus events is what frameworks such as React notice.
        box.focus();
        Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(box, text);
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.dispatchEvent(new Event('change', { bubbles: true }));
        box.blur();
        continue;
      }
      const want = wanted(el, options);
      const isCheckbox = (el as HTMLInputElement).type === 'checkbox' || el.getAttribute('role') === 'checkbox';
      if (want !== isOn(el) && (want || isCheckbox)) el.click();
    }
  }
  // Give the page's own scripts a moment to react.
  await new Promise((resolve) => setTimeout(resolve, 300));

  return answers
    .filter(({ q, options, text }) => {
      if (cardQuestions.has(q)) return cardsDone.has(q);
      const all = optionsOf(q);
      // A number box rejects words, which leaves its value different from what was typed.
      const done = (el: Element) => {
        if (el instanceof HTMLSelectElement) {
          const real = [...el.options].filter((o) => !o.disabled && o.value !== '');
          return real.every((o, i) => o.selected === options.includes(i + 1));
        }
        return text === undefined ? isOn(el) === wanted(el, options) : (el as HTMLInputElement).value === text;
      };
      if (all.length === 0 || !all.every(done)) return false;
      for (const el of all.filter((el) => text !== undefined || el instanceof HTMLSelectElement || isOn(el))) {
        const target = (el as HTMLInputElement).labels?.[0] ?? el;
        target.style.outline = '3px solid #4cc2a2';
      }
      return true;
    })
    .map((a) => a.q);
}

/** True when the question on screen has already been submitted: no Submit button, and its options are spent. */
export function isAnswered(): boolean {
  const submit = /^(submit|finish)( (quiz|test|exam|answers?|assessment|form|all( and finish)?|attempt))?$/i;
  const canSubmit = [
    ...document.querySelectorAll<HTMLElement>('button, input[type=submit], input[type=button], [role=button]'),
  ].some((el) => el.checkVisibility() && submit.test((el.innerText || (el as HTMLInputElement).value || '').trim()));
  if (canSubmit) return false;
  // Option cards stay on screen afterwards; ordinary inputs get disabled.
  if (document.querySelector('[data-testid="multimedia-option-container"]')) return true;
  const inputs = [...document.querySelectorAll('input[type=radio], input[type=checkbox]')];
  return inputs.length > 0 && inputs.every((el) => el.matches(':disabled'));
}

/** True when none of the options just collected is selected. */
export function isUntouched(): boolean {
  return !document.querySelector('[data-localflow]:checked, [data-localflow][aria-checked="true"]');
}

/** Names of the buttons on screen, to explain why a run ended. */
export function buttonNames(): string[] {
  return [...document.querySelectorAll<HTMLElement>('button, input[type=submit], input[type=button], [role=button]')]
    .filter((el) => el.checkVisibility() && !el.closest('#localflow-panel'))
    .map((el) => (el.innerText || (el as HTMLInputElement).value || '').trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 10);
}

/** Presses the page's Next button, if it has one. `saved` is used only when no usual label is found. */
export function clickNext(saved?: NextButton | null): boolean {
  const label = /^(next( (question|page))?|save (and|&) next|continue)\s*[>›»→]*$/i;
  const usable = (el: HTMLElement) => el.checkVisibility() && !el.matches(':disabled, [aria-disabled="true"]');
  const textOf = (el: HTMLElement) => (el.innerText || (el as HTMLInputElement).value || '').trim();
  const clickable = [
    ...document.querySelectorAll<HTMLElement>('button, input[type=submit], input[type=button], [role=button], a'),
  ];
  let button = clickable.find((el) => usable(el) && label.test(textOf(el)));
  if (!button && saved) {
    const same = (el: HTMLElement) => (textOf(el) || el.getAttribute('aria-label') || '').trim().slice(0, 80) === saved.text;
    const spot = document.querySelector<HTMLElement>(saved.selector);
    // The same place with the same words, or else the same words elsewhere.
    button =
      spot && usable(spot) && same(spot) ? spot : saved.text ? clickable.find((el) => usable(el) && same(el)) : undefined;
  }
  // Deferred so this result gets back before the page navigates away.
  if (button) setTimeout(() => button.click(), 50);
  return Boolean(button);
}

/** Presses the quiz's Submit button, unless something is still unanswered. */
export function clickSubmit(): { submitted: boolean; reason?: string } {
  const tagged = [...document.querySelectorAll<HTMLInputElement>('[data-localflow]')];
  const form = tagged[0]?.form ?? tagged[0]?.closest('form');
  const scope: ParentNode = form ?? document;

  for (const id of new Set(tagged.map((el) => el.dataset.localflow!.split(':')[0]))) {
    const chosen = document.querySelector(
      `[data-localflow^="${id}:"]:checked, [data-localflow^="${id}:"][aria-checked="true"], [data-localflow^="${id}:"][data-localflow-on]`,
    );
    const filled = document.querySelector<HTMLInputElement>(
      `input[data-localflow^="${id}:"]:not([type=radio], [type=checkbox]), textarea[data-localflow^="${id}:"], select[data-localflow^="${id}:"]`,
    );
    if (!chosen && !filled?.value.trim()) return { submitted: false, reason: `question ${id} on this page has no answer` };
  }
  const blanks = scope.querySelectorAll<HTMLInputElement>(
    'input:not([type]), input[type=text], input[type=number], input[type=email], textarea, select',
  );
  const needsInput = (el: HTMLInputElement) =>
    el.checkVisibility() &&
    !el.matches(':disabled, [readonly]') &&
    !el.value.trim() &&
    !el.closest('[role=search], .ace_editor, .monaco-editor, .CodeMirror, .cm-editor');
  if ([...blanks].some(needsInput)) {
    return { submitted: false, reason: 'the page has other fields that are still empty' };
  }

  const label = /^(submit|finish)( (quiz|test|exam|answers?|assessment|form|all( and finish)?|attempt))?$/i;
  const find = (root: ParentNode) =>
    [...root.querySelectorAll<HTMLElement>('button, input[type=submit], input[type=button], [role=button]')].filter(
      (el) =>
        el.checkVisibility() &&
        !el.matches(':disabled, [aria-disabled="true"]') &&
        label.test((el.innerText || (el as HTMLInputElement).value || '').trim()),
    );
  // Some quizzes put the button outside the form.
  const inScope = find(scope);
  const buttons = inScope.length ? inScope : find(document);
  if (buttons.length !== 1) return { submitted: false, reason: 'no single Submit button was found' };

  setTimeout(() => buttons[0].click(), 50);
  return { submitted: true };
}

/** A box on the page with progress and Stop. It can be dragged, and shrunk to a dot. */
export function showPanel(text: string): void {
  let box = document.getElementById('localflow-panel');
  if (!box) {
    const panel = document.createElement('div');
    panel.id = 'localflow-panel';
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.textContent = 'Stop';
    stop.style.cssText =
      'padding:4px 12px;cursor:pointer;background:#fff;color:#1d2b27;border:1px solid #b9d8ce;border-radius:4px';
    const hide = stop.cloneNode() as HTMLButtonElement;
    hide.textContent = 'Hide';
    const message = document.createElement('span');
    panel.append(message, stop, hide);

    // Kept for the tab, so the next quiz page shows the box where and how it was left.
    const KEY = 'localflow-panel';
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as { x?: number; y?: number; small?: boolean };
    let small = saved.small ?? false;
    const remember = () => {
      const { left, top } = panel.getBoundingClientRect();
      const moved = panel.style.left ? { x: left, y: top } : {};
      sessionStorage.setItem(KEY, JSON.stringify({ ...moved, small }));
    };
    /** Moves to a position, keeping the whole box on screen. */
    const place = (x: number, y: number) => {
      panel.style.left = `${Math.max(0, Math.min(x, innerWidth - panel.offsetWidth))}px`;
      panel.style.top = `${Math.max(0, Math.min(y, innerHeight - panel.offsetHeight))}px`;
      panel.style.right = 'auto';
    };
    const draw = () => {
      const { left, top, right } = panel.style;
      panel.style.cssText =
        'position:fixed;z-index:2147483647;cursor:move;touch-action:none;user-select:none;box-shadow:0 2px 12px #0003;' +
        (small
          ? 'box-sizing:border-box;width:22px;height:22px;border-radius:50%;background:#a8ecd8;border:2px solid #fff'
          : 'display:flex;gap:10px;align-items:center;padding:10px 14px;border-radius:8px;background:#eefaf6;' +
            'color:#1d2b27;border:1px solid #b9d8ce;font:14px system-ui');
      panel.style.left = left;
      panel.style.top = top || '16px';
      panel.style.right = left ? right : '16px';
      for (const child of [message, stop, hide]) child.style.display = small ? 'none' : '';
      panel.title = small ? 'LocalFlow is working. Click to show, drag to move.' : 'Drag to move';
    };

    let start: { x: number; y: number; left: number; top: number } | undefined;
    let dragged = false;
    panel.addEventListener('pointerdown', (event) => {
      dragged = false;
      if (event.target === stop || event.target === hide) return;
      const { left, top } = panel.getBoundingClientRect();
      start = { x: event.clientX, y: event.clientY, left, top };
      panel.setPointerCapture(event.pointerId);
    });
    panel.addEventListener('pointermove', (event) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      dragged ||= Math.hypot(dx, dy) > 4;
      if (dragged) place(start.left + dx, start.top + dy);
    });
    panel.addEventListener('pointerup', () => {
      start = undefined;
      if (dragged) remember();
    });
    panel.addEventListener('click', (event) => {
      // Keep these clicks from reaching the quiz underneath.
      event.stopPropagation();
      if (event.target === stop) {
        panel.remove();
        void chrome.runtime.sendMessage({ target: 'background', type: 'CANCEL' });
        return;
      }
      if (event.target !== hide && !(small && !dragged)) return;
      small = !small;
      draw();
      if (panel.style.left) place(parseFloat(panel.style.left), parseFloat(panel.style.top));
      remember();
    });

    document.documentElement.append(panel);
    draw();
    if (saved.x !== undefined && saved.y !== undefined) place(saved.x, saved.y);
    box = panel;
  }
  box.firstElementChild!.textContent = text;
}

export function removePanel(): void {
  document.getElementById('localflow-panel')?.remove();
}
