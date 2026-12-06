const logSessionExecutionTrace = async (..._args: unknown[]) => {};
import {
  getDefaultAgentFallbackId,
  getDefaultAgentFallbackName,
} from '../lib/defaultAgent';

const SESSION_PREFIX = 'grove.aiChat.session.v1:';
const META_PREFIX = 'grove.aiChat.meta.v1:';
const INDEX_KEY = 'grove.aiChat.index.v1';
const MAX_ITEMS = 80;

export type StoredChatItem =
  | {
      id: string;
      role: 'user' | 'assistant';
      // string, or multipart array when the message includes images
      content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
      /** Message-window attachments kept separate so the UI can restore their labels. */
      images?: string[];
      documents?: Array<{ name: string; value: string }>;
      cancelled?: boolean;
      error?: string;
      createdAt?: number;
    }
  | {
      id: string;
      type: 'tool-use';
      name: string;
      args: unknown;
      result?: string;
      done: boolean;
    };

export interface ChatSessionMeta {
  sessionKey: string;
  agentId: string | null;
  agentName: string;
  model?: string;
  title: string; // première question ou "Nouveau chat"
  preview: string; // extrait court
  savedAt: number;
  messageCount: number;
  /** Session source d'un fork (pour un futur arbre de conversations). */
  parentKey?: string;
}

type StoredChatSession = {
  savedAt: number;
  items: StoredChatItem[];
};

function storageKey(sessionKey: string): string {
  return `${SESSION_PREFIX}${sessionKey}`;
}

function metaKey(sessionKey: string): string {
  return `${META_PREFIX}${sessionKey}`;
}

export function stableChatSessionKey(parts: Array<string | null | undefined>): string {
  const source = parts.filter(Boolean).join('|') || 'default';
  let hash = 5381;
  for (let i = 0; i < source.length; i += 1) {
    hash = ((hash << 5) + hash) ^ source.charCodeAt(i);
  }
  return Math.abs(hash >>> 0).toString(36);
}

export function readChatSession(sessionKey: string): StoredChatItem[] {
  try {
    const raw = localStorage.getItem(storageKey(sessionKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredChatSession>;
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items.filter((item) => item && typeof item === 'object').slice(-MAX_ITEMS);
  } catch {
    return [];
  }
}

export function writeChatSession(sessionKey: string, items: StoredChatItem[]): void {
  try {
    const session: StoredChatSession = {
      savedAt: Date.now(),
      items: items.slice(-MAX_ITEMS),
    };
    localStorage.setItem(storageKey(sessionKey), JSON.stringify(session));
    logSessionExecutionTrace(sessionKey, readChatSessionMeta(sessionKey), items).catch(() => {});
  } catch {
    /* quota / private mode */
  }
}

export function clearChatSession(sessionKey: string): void {
  try {
    localStorage.removeItem(storageKey(sessionKey));
    localStorage.removeItem(metaKey(sessionKey));
    // Remove from index
    const index = readSessionIndex();
    writeSessionIndex(index.filter((k) => k !== sessionKey));
  } catch {
    /* ignore */
  }
}

// ── Session index ─────────────────────────────────────────────────────────────

function readSessionIndex(): string[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSessionIndex(keys: string[]): void {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(keys));
  } catch {
    /* quota */
  }
}

export function registerSessionInIndex(sessionKey: string): void {
  const index = readSessionIndex();
  if (!index.includes(sessionKey)) {
    writeSessionIndex([sessionKey, ...index]);
  }
}

// ── Session metadata ──────────────────────────────────────────────────────────

export function writeChatSessionMeta(
  sessionKey: string,
  meta: Omit<ChatSessionMeta, 'sessionKey'>
): void {
  try {
    localStorage.setItem(metaKey(sessionKey), JSON.stringify(meta));
    registerSessionInIndex(sessionKey);
  } catch {
    /* quota */
  }
}

export function readChatSessionMeta(sessionKey: string): ChatSessionMeta | null {
  try {
    const raw = localStorage.getItem(metaKey(sessionKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Omit<ChatSessionMeta, 'sessionKey'>;
    return { ...parsed, sessionKey };
  } catch {
    return null;
  }
}

export function renameChatSession(sessionKey: string, newTitle: string): void {
  const meta = readChatSessionMeta(sessionKey);
  if (!meta) return;
  writeChatSessionMeta(sessionKey, { ...meta, title: newTitle, preview: newTitle });
}

// Fork: clone `sourceKey` up to (and including) `upToItemId` into a new session.
// Tool pills that were already `done` are preserved in the copy.
export function forkChatSession(
  sourceKey: string,
  upToItemId: string,
  newKey: string,
  meta: { agentId: string | null; agentName: string; model?: string; parentKey?: string }
): StoredChatItem[] | null {
  const items = readChatSession(sourceKey);
  const idx = items.findIndex((item) => item.id === upToItemId);
  const base = idx === -1 ? items : items.slice(0, idx + 1);
  if (base.length === 0) return null;

  writeChatSession(newKey, base);

  const firstUserMsg = base.find(
    (item): item is Extract<StoredChatItem, { role: string }> =>
      'role' in item && item.role === 'user'
  );
  const title =
    firstUserMsg && typeof firstUserMsg.content === 'string'
      ? firstUserMsg.content.slice(0, 60).replace(/\n/g, ' ')
      : 'Conversation';
  const messageCount = base.filter((item) => 'role' in item).length;

  writeChatSessionMeta(newKey, {
    agentId: meta.agentId || getDefaultAgentFallbackId(),
    agentName:
      meta.agentName && meta.agentName !== 'Unknown'
        ? meta.agentName
        : getDefaultAgentFallbackName(),
    model: meta.model,
    title,
    preview: title,
    savedAt: Date.now(),
    messageCount,
    parentKey: meta.parentKey ?? sourceKey,
  });

  return base;
}

export function listChatSessions(): ChatSessionMeta[] {
  try {
    const index = readSessionIndex();
    const sessions: ChatSessionMeta[] = [];

    for (const key of index) {
      // Skip sessions that no longer have data
      const raw = localStorage.getItem(storageKey(key));
      if (!raw) continue;

      const meta = readChatSessionMeta(key);
      if (meta) {
        let healed = false;
        const nextMeta: ChatSessionMeta = { ...meta };

        // Auto-heal 'Unknown' or empty agent names
        if (!nextMeta.agentName || nextMeta.agentName.trim().toLowerCase() === 'unknown') {
          nextMeta.agentName = getDefaultAgentFallbackName();
          nextMeta.agentId = nextMeta.agentId || getDefaultAgentFallbackId();
          healed = true;
        }

        if (healed) {
          try {
            localStorage.setItem(metaKey(key), JSON.stringify(nextMeta));
          } catch {}
        }

        sessions.push(nextMeta);
      } else {
        // Build meta from stored items for legacy sessions
        try {
          const parsed = JSON.parse(raw) as Partial<StoredChatSession>;
          if (!Array.isArray(parsed.items) || parsed.items.length === 0) continue;

          const firstUserMsg = parsed.items.find(
            (item): item is Extract<StoredChatItem, { role: string }> =>
              'role' in item && item.role === 'user'
          );
          const title =
            firstUserMsg && typeof firstUserMsg.content === 'string'
              ? firstUserMsg.content.slice(0, 60).replace(/\n/g, ' ')
              : 'Conversation';
          const preview = title;
          const msgCount = parsed.items.filter((i) => 'role' in i).length;

          const legacyMeta: ChatSessionMeta = {
            sessionKey: key,
            agentId: getDefaultAgentFallbackId(),
            agentName: getDefaultAgentFallbackName(),
            title,
            preview,
            savedAt: parsed.savedAt ?? Date.now(),
            messageCount: msgCount,
          };

          // Heal and persist metadata for legacy session
          writeChatSessionMeta(key, legacyMeta);
          sessions.push(legacyMeta);
        } catch {
          /* skip corrupt */
        }
      }
    }

    return sessions.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}
