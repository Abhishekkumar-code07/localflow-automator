/**
 * Code viewers only draw the lines on screen, so page text misses the rest of a file.
 * This reads the full text from the viewer itself. It must be injected into the page's MAIN world,
 * and like other injected functions must not use anything declared outside its body.
 */
export function readCode(): string[] {
  type Viewer = Element & {
    env?: { editor?: { getValue(): string } }; // Ace
    CodeMirror?: { getValue(): string }; // CodeMirror 5
  };
  const monaco = (window as { monaco?: { editor?: { getModels?(): { getValue(): string }[] } } }).monaco;
  const texts = [
    ...[...document.querySelectorAll<Viewer>('.ace_editor, .CodeMirror')].map(
      (el) => el.env?.editor?.getValue() ?? el.CodeMirror?.getValue(),
    ),
    ...(monaco?.editor?.getModels?.() ?? []).map((model) => model.getValue()),
  ];
  return texts.filter((t): t is string => Boolean(t?.trim())).map((t) => t.slice(0, 20_000));
}
