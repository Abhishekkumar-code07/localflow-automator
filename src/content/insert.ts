// Injected into the page's MAIN world with chrome.scripting.executeScript({ func }), so it must be self-contained.

/**
 * Replaces the text of the page's code editor (Ace, Monaco or CodeMirror). Nothing is run or submitted.
 * The change is made through the editor, so the site notices it and Ctrl+Z undoes it.
 */
export function insertCode(code: string): boolean {
  interface Target {
    element: Element;
    write: () => void;
  }
  type Holder = Element & {
    env?: { editor?: { getReadOnly(): boolean; setValue(text: string, cursor: number): void; focus(): void } };
    CodeMirror?: { getOption(name: string): unknown; setValue(text: string): void; focus(): void };
    cmView?: { view?: CodeMirror6 };
    cmTile?: { view?: CodeMirror6 };
  };
  interface CodeMirror6 {
    state: { readOnly: boolean; doc: { length: number } };
    dispatch(change: object): void;
    focus(): void;
  }
  interface Monaco {
    getDomNode(): Element | null;
    getRawOptions(): { readOnly?: boolean };
    getModel(): { getFullModelRange(): object } | null;
    executeEdits(source: string, edits: object[]): void;
    pushUndoStop(): void;
    focus(): void;
  }

  const targets: Target[] = [];
  for (const element of document.querySelectorAll<Holder>('.ace_editor')) {
    const editor = element.env?.editor;
    if (editor && !editor.getReadOnly()) targets.push({ element, write: () => (editor.setValue(code, -1), editor.focus()) });
  }
  for (const element of document.querySelectorAll<Holder>('.CodeMirror')) {
    const editor = element.CodeMirror;
    if (editor && !editor.getOption('readOnly')) targets.push({ element, write: () => (editor.setValue(code), editor.focus()) });
  }
  for (const element of document.querySelectorAll<Holder>('.cm-content')) {
    const view = element.cmView?.view ?? element.cmTile?.view;
    if (view && !view.state.readOnly) {
      targets.push({
        element,
        write: () => (view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code } }), view.focus()),
      });
    }
  }
  const monaco = (window as { monaco?: { editor?: { getEditors?(): Monaco[] } } }).monaco;
  for (const editor of monaco?.editor?.getEditors?.() ?? []) {
    const element = editor.getDomNode();
    const model = editor.getModel();
    if (!element || !model || editor.getRawOptions().readOnly) continue;
    targets.push({
      element,
      write: () => {
        editor.pushUndoStop();
        editor.executeEdits('localflow', [{ range: model.getFullModelRange(), text: code }]);
        editor.pushUndoStop();
        editor.focus();
      },
    });
  }

  // With several editors, the one being typed in, or else the biggest on screen.
  const size = ({ element }: Target) => element.getBoundingClientRect().width * element.getBoundingClientRect().height;
  const visible = targets.filter((t) => t.element.checkVisibility() && size(t) > 0);
  const target = visible.find((t) => t.element.contains(document.activeElement)) ?? visible.sort((a, b) => size(b) - size(a))[0];
  target?.write();
  return Boolean(target);
}
