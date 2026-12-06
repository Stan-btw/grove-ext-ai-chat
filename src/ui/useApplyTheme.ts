import { useEffect } from 'react';
import type { GroveSettings } from '../types';

function applyTheme(s: Pick<GroveSettings, 'theme' | 'accentColor'>) {
  let theme = s.theme ?? 'light';
  if (theme === 'auto') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.setProperty('--accent', s.accentColor ?? '#52525B');
}

export function useApplyTheme() {
  useEffect(() => {
    // Apply on mount
    window.grove.settings
      .get()
      .then(applyTheme)
      .catch((err) => console.error('[useApplyTheme] Failed to fetch settings:', err));

    // Re-apply whenever any window changes a setting (broadcast via IPC)
    window.grove.settings.onChanged(applyTheme);

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      window.grove.settings
        .get()
        .then(applyTheme)
        .catch(() => {});
    };
    mediaQuery.addEventListener('change', handleMediaChange);

    return () => {
      window.grove.settings.offChanged(applyTheme);
      mediaQuery.removeEventListener('change', handleMediaChange);
    };
  }, []);
}
