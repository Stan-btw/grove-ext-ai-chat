import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, MessageSquare, PanelLeftClose, Plus, Sparkles, Trash2 } from 'lucide-react';
import { AgentAvatar } from '../../avatar/AgentAvatar';
import { Button } from '@grove/ui';
import { SidebarSearchInput } from '../../ui/SidebarSearchInput';
import { useWindowFocusRefresh } from '../../ui/useWindowFocusRefresh';
import {
  clearChatSession,
  listChatSessions,
  renameChatSession,
  type ChatSessionMeta,
} from '../../ui/aiChatSessions';
import type { GroveAgent } from '../../types';

export interface ChatSidebarProps {
  activeAgent: GroveAgent | null;
  activeSessionKey: string | null;
  onSelectAgent: (agent: GroveAgent) => void;
  onSelectSession: (sessionKey: string, agentId: string | null) => void;
  onNewChat: () => void;
  isOpen?: boolean;
  resizable?: boolean;
  onToggleSidebar?: () => void;
  onOpenQuickSearch?: () => void;
}

import { formatDate, formatRelativeTime } from '../../ui/formatDateTime';

function formatRelDate(ts: number): string {
  const secs = Math.floor((Date.now() - ts) / 1000);
  if (secs < 60) return formatRelativeTime(0, 'second');
  const mins = Math.floor(secs / 60);
  if (mins < 60) return formatRelativeTime(-mins, 'minute');
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return formatRelativeTime(-hrs, 'hour');
  const days = Math.floor(hrs / 24);
  if (days < 7) return formatRelativeTime(-days, 'day');
  return formatDate(ts, { day: 'numeric', month: 'short' });
}

export function ChatSidebar({
  activeAgent,
  activeSessionKey,
  onSelectAgent,
  onSelectSession,
  onNewChat,
  isOpen = true,
  resizable = false,
  onToggleSidebar,
  onOpenQuickSearch,
}: ChatSidebarProps) {
  const [agents, setAgents] = useState<GroveAgent[]>([]);
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const reload = useCallback(() => {
    window.grove?.agents
      ?.list()
      .then((list: GroveAgent[]) => setAgents(list.filter((a) => a.agentType !== 'subagent')))
      .catch(() => {});
    setSessions(listChatSessions());
  }, []);

  useEffect(() => {
    reload();
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('grove.aiChat.')) reload();
    };
    window.addEventListener('storage', onStorage);
    window.grove?.agents?.onChanged?.(reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.grove?.agents?.offChanged?.(reload);
    };
  }, [reload, activeSessionKey]);

  useWindowFocusRefresh(reload);

  const handleDelete = useCallback(
    (e: React.MouseEvent, sessionKey: string) => {
      e.stopPropagation();
      clearChatSession(sessionKey);
      setSessions((prev) => prev.filter((s) => s.sessionKey !== sessionKey));
      if (sessionKey === activeSessionKey) onNewChat();
    },
    [activeSessionKey, onNewChat]
  );

  const commitRename = useCallback(
    (sessionKey: string) => {
      const trimmed = renameValue.trim();
      if (trimmed) {
        renameChatSession(sessionKey, trimmed);
        setSessions((prev) =>
          prev.map((s) => (s.sessionKey === sessionKey ? { ...s, title: trimmed } : s))
        );
      }
      setRenamingKey(null);
      setRenameValue('');
    },
    [renameValue]
  );

  if (!resizable && !isOpen) return null;

  const normalizedSearch = search.trim().toLowerCase();
  const filteredSessions = normalizedSearch
    ? sessions.filter((s) => (s.title || 'Nouveau chat').toLowerCase().includes(normalizedSearch))
    : sessions;
  const filteredAgents = normalizedSearch
    ? agents.filter(
        (a) =>
          a.name.toLowerCase().includes(normalizedSearch) ||
          (a.agentType ?? '').toLowerCase().includes(normalizedSearch)
      )
    : agents;
  const showAgentsList = agentsOpen || (normalizedSearch.length > 0 && filteredAgents.length > 0);

  return (
    <aside
      className={
        resizable
          ? 'flex h-full w-full min-w-0 flex-col overflow-hidden bg-transparent'
          : 'flex h-full w-56 shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar'
      }
    >
      <div className="flex shrink-0 items-center justify-between border-b border-sidebar-border px-3 py-2.5">
        <span className="select-none text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted-foreground">
          Conversations
        </span>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" onClick={onNewChat} title="Nouveau chat">
            <Plus size={15} />
          </Button>
          {!resizable && onToggleSidebar && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggleSidebar}
              title="Masquer la barre latérale"
              aria-label="Masquer la barre latérale"
            >
              <PanelLeftClose size={14} />
            </Button>
          )}
        </div>
      </div>

      <div className="shrink-0 border-b border-sidebar-border px-2.5 py-2">
        <SidebarSearchInput
          value={search}
          onChange={setSearch}
          placeholder="Rechercher…"
          ariaLabel="Rechercher une conversation ou un agent"
          onOpenQuickSearch={onOpenQuickSearch}
        />
      </div>

      <div className="shrink-0 border-b border-sidebar-border">
        <button
          type="button"
          onClick={() => setAgentsOpen((v) => !v)}
          className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-sidebar-accent"
        >
          {activeAgent ? (
            <AgentAvatar agent={activeAgent} size={26} className="rounded-full border-2 border-primary" />
          ) : (
            <div className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
              <Sparkles size={12} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-sidebar-foreground">
              {activeAgent?.name ?? 'Choisir un agent'}
            </div>
            {activeAgent && (
              <div className="truncate text-[10px] text-muted-foreground">
                {activeAgent.agentType ?? 'agent'}
              </div>
            )}
          </div>
          <ChevronDown
            size={12}
            className={`shrink-0 text-muted-foreground transition-transform ${showAgentsList ? 'rotate-180' : ''}`}
          />
        </button>

        {showAgentsList && (
          <div className="flex max-h-52 flex-col gap-0.5 overflow-y-auto px-2 pb-2 pt-1">
            {filteredAgents.map((agent) => {
              const isActive = activeAgent?.id === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => {
                    onSelectAgent(agent);
                    setAgentsOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                    isActive ? 'bg-muted font-semibold' : 'hover:bg-sidebar-accent'
                  }`}
                >
                  <AgentAvatar
                    agent={agent}
                    size={22}
                    className={`rounded-full ${isActive ? 'border-2 border-primary' : 'border border-border'}`}
                  />
                  <span className="flex-1 truncate text-xs text-sidebar-foreground">{agent.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-1.5 py-2">
        {filteredSessions.length === 0 ? (
          <div className="select-none px-3 py-6 text-center text-[11px] text-muted-foreground">
            {search ? 'Aucun résultat' : 'Aucune session sauvegardée'}
          </div>
        ) : (
          filteredSessions.map((session) => {
            const isActive = session.sessionKey === activeSessionKey;
            const isRenaming = renamingKey === session.sessionKey;
            return (
              <div
                key={session.sessionKey}
                role="button"
                tabIndex={0}
                onClick={() => onSelectSession(session.sessionKey, session.agentId)}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  setRenamingKey(session.sessionKey);
                  setRenameValue(session.title || '');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isRenaming) {
                    onSelectSession(session.sessionKey, session.agentId);
                  }
                }}
                className={`group mb-0.5 flex w-full cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${
                  isActive
                    ? 'border-border bg-sidebar-accent'
                    : 'border-transparent hover:bg-sidebar-accent/60'
                }`}
              >
                <MessageSquare
                  size={13}
                  className={`mt-0.5 shrink-0 ${isActive ? 'text-foreground' : 'text-muted-foreground/60'}`}
                />
                <div className="min-w-0 flex-1">
                  {isRenaming ? (
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(session.sessionKey);
                        if (e.key === 'Escape') {
                          setRenamingKey(null);
                          setRenameValue('');
                        }
                        e.stopPropagation();
                      }}
                      onBlur={() => commitRename(session.sessionKey)}
                      className="w-full rounded border border-primary bg-background px-1 py-px text-xs text-foreground outline-none"
                    />
                  ) : (
                    <div
                      title="Double-clic pour renommer"
                      className={`truncate text-xs leading-tight ${
                        isActive ? 'font-semibold text-sidebar-accent-foreground' : 'text-sidebar-foreground'
                      }`}
                    >
                      {session.title || 'Nouveau chat'}
                    </div>
                  )}
                  <div className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground/70">
                    <span>{formatRelDate(session.savedAt)}</span>
                    {session.messageCount > 0 && <span>· {session.messageCount} msg</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDelete(e, session.sessionKey)}
                  title="Supprimer cette session"
                  className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
