/**
 * Host SDK helper for cross-window extension handoffs.
 *
 * Lets any extension send a payload (e.g. file paths from Files) to its own
 * window cleanly whether that window is already open (via Tauri event) or
 * closed (via URL query params on `openWindow`).
 */

import { emit } from '@tauri-apps/api/event';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

const IN_TAURI = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function emitIfExtensionWindowOpen(
  label: string,
  eventName: string,
  payload?: unknown
): Promise<boolean> {
  if (!IN_TAURI) return false;
  try {
    const existing = await WebviewWindow.getByLabel(label);
    if (!existing) return false;
    await emit(eventName, payload);
    return true;
  } catch {
    return false;
  }
}

export async function emitExtensionEvent(eventName: string, payload?: unknown): Promise<void> {
  if (!IN_TAURI) return;
  await emit(eventName, payload).catch(() => {});
}
