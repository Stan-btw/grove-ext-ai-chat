import {
  clearChatSession,
  listChatSessions,
  readChatSession,
  readChatSessionMeta,
  writeChatSession,
  writeChatSessionMeta,
  type ChatSessionMeta,
  type StoredChatItem,
} from '../ui/aiChatSessions';
import type { GroveAgent } from '../types';
import {
  getDefaultAgentFallbackId,
  getDefaultAgentFallbackName,
} from '../lib/defaultAgent';
import type { MessageItem } from './types';

/**
 * Sessions created by the Message surface are flagged with this marker so the
 * `/sessions` picker only lists conversations that belong to this window and
 * not every Anansi / AI Chat session stored in the same index.
 */
const MARKER_PREFIX = 'grove.message.session.v1:';

function markerKey(sessionKey: string): string {
  return `${MARKER_PREFIX}${sessionKey}`;
}

export function markMessageSession(sessionKey: string): void {
  try {
    localStorage.setItem(markerKey(sessionKey), '1');
  } catch {
    /* quota / private mode */
  }
}

export function isMessageSession(sessionKey: string): boolean {
  try {
    return localStorage.getItem(markerKey(sessionKey)) === '1';
  } catch {
    return false;
  }
}

export function listMessageSessions(): ChatSessionMeta[] {
  return listChatSessions().filter((session) => isMessageSession(session.sessionKey));
}

function toStoredItems(messages: MessageItem[]): StoredChatItem[] {
  return messages
    .filter((message) => !message.streaming)
    .filter(
      (message) =>
        message.content.trim().length > 0 ||
        Boolean(message.images?.length) ||
        Boolean(message.documents?.length) ||
        Boolean(message.steps?.length) ||
        Boolean(message.cancelled)
    )
    .map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      images: message.images,
      documents: message.documents,
      cancelled: message.cancelled,
      error: message.error,
      createdAt: message.createdAt,
      ...(message.agentId ? { agentId: message.agentId } : {}),
      ...(message.agentName ? { agentName: message.agentName } : {}),
      ...(message.agentIcon ? { agentIcon: message.agentIcon } : {}),
      ...(message.agentAvatarColor ? { agentAvatarColor: message.agentAvatarColor } : {}),
      ...(message.agentBackend ? { agentBackend: message.agentBackend } : {}),
      ...(message.steps?.length ? { steps: message.steps } : {}),
      ...(message.workedSeconds != null ? { workedSeconds: message.workedSeconds } : {}),
    }));
}

/** Persists the visible thread into the shared chat-session storage. */
export function saveMessageSession(
  sessionKey: string,
  messages: MessageItem[],
  agent: GroveAgent | null,
  groupMeta?: { groupMode?: boolean; groupAgentIds?: string[] }
): void {
  if (!sessionKey) return;

  const stored = toStoredItems(messages);
  if (stored.length === 0) return;

  writeChatSession(sessionKey, stored);

  const firstUser = messages.find((message) => message.role === 'user');
  const titleSource = firstUser?.content.trim() ?? '';
  const title = titleSource
    ? titleSource.slice(0, 60).replace(/\s+/g, ' ')
    : firstUser?.images?.length
      ? 'Image'
      : 'New conversation';

  writeChatSessionMeta(sessionKey, {
    agentId: groupMeta?.groupMode ? 'group' : (agent?.id ?? getDefaultAgentFallbackId()),
    agentName: groupMeta?.groupMode ? 'Group' : (agent?.name ?? getDefaultAgentFallbackName()),
    model: agent?.model,
    title,
    preview: titleSource ? titleSource.slice(0, 120).replace(/\s+/g, ' ') : title,
    savedAt: Date.now(),
    messageCount: messages.length,
    ...(groupMeta?.groupMode ? { groupMode: true, groupAgentIds: groupMeta.groupAgentIds } : {}),
  } as any);

  markMessageSession(sessionKey);
}

function fromStoredItems(items: StoredChatItem[]): MessageItem[] {
  return items.flatMap((item): MessageItem[] => {
    if (!('role' in item)) return [];

    let content = '';
    const images: string[] = [...(item.images ?? [])];

    if (typeof item.content === 'string') {
      content = item.content;
    } else {
      for (const part of item.content) {
        if (part.type === 'text' && typeof part.text === 'string') {
          content += part.text;
        } else if (part.type === 'image_url' && part.image_url?.url) {
          if (!images.includes(part.image_url.url)) images.push(part.image_url.url);
        }
      }
    }

    const itemAny = item as any;
    return [
      {
        id: item.id,
        role: item.role,
        content,
        images: images.length > 0 ? images : undefined,
        documents: item.documents,
        cancelled: item.cancelled,
        createdAt: item.createdAt ?? Date.now(),
        error: item.error,
        ...(itemAny.agentId ? { agentId: itemAny.agentId } : {}),
        ...(itemAny.agentName ? { agentName: itemAny.agentName } : {}),
        ...(itemAny.agentIcon ? { agentIcon: itemAny.agentIcon } : {}),
        ...(itemAny.agentAvatarColor ? { agentAvatarColor: itemAny.agentAvatarColor } : {}),
        ...(itemAny.agentBackend ? { agentBackend: itemAny.agentBackend } : {}),
        ...(Array.isArray(itemAny.steps) ? { steps: itemAny.steps } : {}),
        ...(typeof itemAny.workedSeconds === 'number'
          ? { workedSeconds: itemAny.workedSeconds }
          : {}),
      },
    ];
  });
}

export interface LoadedMessageSession {
  messages: MessageItem[];
  meta: ChatSessionMeta | null;
}

export function loadMessageSession(sessionKey: string): LoadedMessageSession {
  return {
    messages: fromStoredItems(readChatSession(sessionKey)),
    meta: readChatSessionMeta(sessionKey),
  };
}

export function forgetMessageSession(sessionKey: string): void {
  clearChatSession(sessionKey);
  try {
    localStorage.removeItem(markerKey(sessionKey));
  } catch {
    /* noop */
  }
}
