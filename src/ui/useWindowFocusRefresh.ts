import { useEffect, useRef } from 'react';

/**
 * Re-fetches data when the browser window regains focus or becomes visible.
 *
 * Includes a built-in throttle (default 1 500 ms) so rapid focus/blur cycles
 * (e.g. Cmd-Tab bounce) don't hammer the backend.
 *
 * Usage:
 * ```ts
 * useWindowFocusRefresh(loadAll);            // default 1.5 s throttle
 * useWindowFocusRefresh(loadAll, { throttleMs: 5000 }); // 5 s for heavy calls
 * ```
 */
export function useWindowFocusRefresh(
  onRefresh: () => void | Promise<void>,
  options?: { throttleMs?: number }
) {
  const lastRef = useRef(0);
  const cbRef = useRef(onRefresh);
  cbRef.current = onRefresh;

  const throttle = options?.throttleMs ?? 1500;

  useEffect(() => {
    const trigger = () => {
      const now = Date.now();
      if (now - lastRef.current > throttle) {
        lastRef.current = now;
        void cbRef.current();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') trigger();
    };

    window.addEventListener('focus', trigger);
    document.addEventListener('visibilitychange', onVisibility);

    // Tauri-specific: the Launcher fires onShow when the window is shown via
    // the global hotkey, which doesn't always trigger a DOM "focus" event.
    const groveShow = window.grove?.window;
    groveShow?.onShow?.(trigger);

    return () => {
      window.removeEventListener('focus', trigger);
      document.removeEventListener('visibilitychange', onVisibility);
      groveShow?.offShow?.(trigger);
    };
  }, [throttle]);
}
