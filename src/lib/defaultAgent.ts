import type { GroveAgent, GroveSettings } from '../types';

/** Built-in agent every surface falls back to when no user default resolves. */
export const BUILTIN_DEFAULT_AGENT_ID = 'billie';
export const BUILTIN_DEFAULT_AGENT_NAME = 'Billie';

const DEFAULT_AGENT_CACHE_KEY = 'grove:default-agent-cache';

type AgentLike = Pick<GroveAgent, 'id'>;

export interface CachedDefaultAgent {
  id: string;
  name: string;
  icon?: string;
  voiceId?: string;
}

let memoryCachedDefaultAgent: CachedDefaultAgent | null | undefined = undefined;

/**
 * Persists the resolved user default agent so synchronous callers (session
 * fallbacks, search placeholders, status labels) immediately reflect the
 * user's choice without flashing the built-in fallback.
 */
export function cacheDefaultAgent(agent: CachedDefaultAgent | null): void {
  const normalized: CachedDefaultAgent | null =
    agent && agent.id && agent.name
      ? {
          id: agent.id,
          name: agent.name,
          ...(agent.icon ? { icon: agent.icon } : {}),
          ...(agent.voiceId ? { voiceId: agent.voiceId } : {}),
        }
      : null;

  memoryCachedDefaultAgent = normalized;
  try {
    if (typeof localStorage === 'undefined') return;
    if (normalized) {
      localStorage.setItem(DEFAULT_AGENT_CACHE_KEY, JSON.stringify(normalized));
    } else {
      localStorage.removeItem(DEFAULT_AGENT_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy errors.
  }
}

/** Returns the last resolved user default agent from memory or localStorage. */
export function getCachedDefaultAgent(): CachedDefaultAgent | null {
  if (memoryCachedDefaultAgent !== undefined) return memoryCachedDefaultAgent;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(DEFAULT_AGENT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDefaultAgent>;
    if (typeof parsed?.id === 'string' && typeof parsed?.name === 'string' && parsed.id && parsed.name) {
      memoryCachedDefaultAgent = {
        id: parsed.id,
        name: parsed.name,
        ...(typeof parsed.icon === 'string' ? { icon: parsed.icon } : {}),
        ...(typeof parsed.voiceId === 'string' ? { voiceId: parsed.voiceId } : {}),
      };
      return memoryCachedDefaultAgent;
    }
  } catch {
    // Ignore malformed cache.
  }
  return null;
}

/** Clears the in-memory and persisted default agent cache (useful for tests). */
export function clearCachedDefaultAgent(): void {
  memoryCachedDefaultAgent = undefined;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(DEFAULT_AGENT_CACHE_KEY);
    }
  } catch {
    // Ignore.
  }
}

/** Best-effort synchronous default agent id (user choice if known, else built-in). */
export function getDefaultAgentFallbackId(): string {
  return getCachedDefaultAgent()?.id || BUILTIN_DEFAULT_AGENT_ID;
}

/** Best-effort synchronous default agent display name (user choice if known, else built-in). */
export function getDefaultAgentFallbackName(): string {
  return getCachedDefaultAgent()?.name || BUILTIN_DEFAULT_AGENT_NAME;
}

/**
 * Returns the first preferred agent id that actually exists in `agents`, then
 * the built-in default, then the first available agent. The result is always
 * an id present in `agents` (or `null` when the list is empty).
 */
export function resolveAgentId(
  agents: AgentLike[],
  ...preferred: Array<string | null | undefined>
): string | null {
  for (const id of preferred) {
    if (id && agents.some((agent) => agent.id === id)) return id;
  }
  return (
    agents.find((agent) => agent.id === BUILTIN_DEFAULT_AGENT_ID)?.id ??
    agents[0]?.id ??
    null
  );
}

/** Same as `resolveAgentId`, returning the matching agent object. */
export function resolveDefaultAgent<T extends AgentLike>(
  agents: T[],
  ...preferred: Array<string | null | undefined>
): T | null {
  const id = resolveAgentId(agents, ...preferred);
  if (!id) return null;
  return agents.find((agent) => agent.id === id) ?? null;
}

/** Launcher override, inheriting the global default when unset. */
export function launcherDefaultAgentId(
  settings: Pick<GroveSettings, 'defaultAgentId' | 'launcherAiAgentId'> | null | undefined
): string | null {
  return settings?.launcherAiAgentId || settings?.defaultAgentId || null;
}
