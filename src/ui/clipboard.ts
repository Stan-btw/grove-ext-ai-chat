// Clipboard bridging + small DOM helpers shared by every view's context menu.
//
// navigator.clipboard works inside the Tauri webview; fall back to the Grove
// bridge (and the native clipboard history) when it is unavailable.

export async function copyText(text: string): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    try {
      await window.grove?.writeClipboard?.(text);
    } catch {
      /* ignore */
    }
  }
}

export async function readClipboardText(): Promise<string> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    try {
      const entries = (await window.grove?.getClipboard?.()) as Array<{ text?: string }> | undefined;
      return entries?.[0]?.text ?? '';
    } catch {
      return '';
    }
  }
}

/** Insert text at the caret of a textarea/input, preserving React's controlled state. */
export async function pasteIntoElement(el: HTMLTextAreaElement | HTMLInputElement): Promise<void> {
  const text = await readClipboardText();
  if (!text) return;
  el.focus();
  // execCommand fires a real `input` event, which controlled React inputs observe.
  const inserted = document.execCommand('insertText', false, text);
  if (inserted) return;
  // Fallback: use the native value setter so React's onChange still fires.
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, el.value.slice(0, start) + text + el.value.slice(end));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  const caret = start + text.length;
  el.setSelectionRange(caret, caret);
}

/** Select all text inside a DOM container (used for terminal output / read-only regions). */
export function selectElementText(el: HTMLElement | null): void {
  if (!el) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
