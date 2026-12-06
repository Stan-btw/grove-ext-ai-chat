// Shared agent-language catalog. Used by the agent form (selector), the chat
// bridge (response-language directive), and the dictation hook (STT language).
//
// `code` is the value stored on the agent and passed to whisper as the STT
// language. `'auto'` means "no preference" → no prompt directive and whisper
// auto-detects. `name` is the English label injected into the system prompt.

export interface AgentLanguage {
  code: string;
  label: string; // shown in the UI selector
  name: string; // English name used in the prompt directive
}

export const AGENT_LANGUAGES: AgentLanguage[] = [
  { code: 'auto', label: 'Auto (detect)', name: '' },
  { code: 'fr', label: 'Français', name: 'French' },
  { code: 'en', label: 'English', name: 'English' },
  { code: 'es', label: 'Español', name: 'Spanish' },
  { code: 'de', label: 'Deutsch', name: 'German' },
  { code: 'it', label: 'Italiano', name: 'Italian' },
  { code: 'pt', label: 'Português', name: 'Portuguese' },
  { code: 'nl', label: 'Nederlands', name: 'Dutch' },
  { code: 'zh', label: '中文', name: 'Chinese' },
  { code: 'ja', label: '日本語', name: 'Japanese' },
  { code: 'ar', label: 'العربية', name: 'Arabic' },
  { code: 'hi', label: 'हिन्दी', name: 'Hindi' },
];

/** English language name for a code, or '' for 'auto'/unknown. */
export function languageName(code: string | undefined | null): string {
  if (!code || code === 'auto') return '';
  return AGENT_LANGUAGES.find((l) => l.code === code)?.name ?? '';
}

/** STT/whisper language code, or undefined for 'auto'/unset (auto-detect). */
export function dictationLanguage(code: string | undefined | null): string | undefined {
  if (!code || code === 'auto') return undefined;
  return code;
}
