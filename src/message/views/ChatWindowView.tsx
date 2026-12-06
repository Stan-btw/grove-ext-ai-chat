import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Bot, MessageSquare, PanelLeft, Pin, Plus } from 'lucide-react';
import { WindowFrame, type WindowFrameController } from '@grove/ui';
import { WindowQuickSearch } from '../../ui/WindowQuickSearch';
import type { QuickSearchItem } from '../../ui/quickSearchModel';
import { useApplyTheme } from '../../ui/useApplyTheme';
import { listChatSessions, type ChatSessionMeta } from '../../ui/aiChatSessions';
import type { GroveAgent } from '../../types';
import { ChatSidebar } from '../components/ChatSidebar';
import { useChatWorkspace } from '../hooks/useChatWorkspace';
import { MessageView } from '../MessageView';

export function ChatWindowView() {
  useApplyTheme();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialQuery = params.get('q') ?? '';
  const chromeRef = useRef<WindowFrameController>(null);

  const {
    activeAgent,
    sessionKey,
    sessionCounter,
    handleSelectAgent,
    handleSelectSession,
    handleNewChat,
    handleSessionMetaUpdate,
  } = useChatWorkspace({
    initialAgentId: params.get('agentId'),
    initialSessionKey: params.get('sessionKey'),
    scopePrefix: 'ai-window',
  });

  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [agents, setAgents] = useState<GroveAgent[]>([]);
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);

  const reloadSearchData = useCallback(() => {
    window.grove?.agents
      ?.list()
      .then((list: GroveAgent[]) => setAgents(list.filter((a) => a.agentType !== 'subagent')))
      .catch(() => {});
    setSessions(listChatSessions());
  }, []);

  useEffect(() => {
    reloadSearchData();
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('grove.aiChat.')) reloadSearchData();
    };
    window.addEventListener('storage', onStorage);
    window.grove?.agents?.onChanged?.(reloadSearchData);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.grove?.agents?.offChanged?.(reloadSearchData);
    };
  }, [reloadSearchData, sessionKey, sessionCounter, quickSearchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        chromeRef.current?.toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let mounted = true;
    try {
      getCurrentWindow()
        .isAlwaysOnTop()
        .then((val) => {
          if (mounted) setIsAlwaysOnTop(Boolean(val));
        })
        .catch(() => {});
    } catch {
      /* non-Tauri preview */
    }
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleAlwaysOnTop = useCallback(async () => {
    try {
      const next = !isAlwaysOnTop;
      await getCurrentWindow().setAlwaysOnTop(next);
      setIsAlwaysOnTop(next);
    } catch (e) {
      console.error('Failed to toggle always on top:', e);
    }
  }, [isAlwaysOnTop]);

  const quickSearchItems = useMemo<QuickSearchItem[]>(() => {
    const actionItems: QuickSearchItem[] = [
      {
        id: 'chat-new',
        label: 'Nouvelle conversation',
        group: 'Actions',
        icon: <Plus size={14} />,
        onSelect: handleNewChat,
      },
      {
        id: 'chat-toggle-sidebar',
        label: 'Afficher / Masquer la barre latérale',
        group: 'Actions',
        shortcut: '⌘B',
        icon: <PanelLeft size={14} />,
        onSelect: () => chromeRef.current?.toggleSidebar(),
      },
    ];

    const agentItems: QuickSearchItem[] = agents.map((agent) => ({
      id: `chat-agent-${agent.id}`,
      label: agent.name,
      subtitle: agent.agentType ?? 'agent',
      group: 'Agents',
      badge: activeAgent?.id === agent.id ? 'Actif' : undefined,
      icon: <Bot size={14} />,
      onSelect: () => handleSelectAgent(agent),
    }));

    const sessionItems: QuickSearchItem[] = sessions.map((session) => ({
      id: `chat-session-${session.sessionKey}`,
      label: session.title || 'Nouveau chat',
      subtitle: session.messageCount > 0 ? `${session.messageCount} msg` : undefined,
      group: 'Conversations',
      badge: session.sessionKey === sessionKey ? 'Ouverte' : undefined,
      icon: <MessageSquare size={14} />,
      onSelect: () => handleSelectSession(session.sessionKey, session.agentId),
    }));

    return [...actionItems, ...agentItems, ...sessionItems];
  }, [
    activeAgent?.id,
    agents,
    handleNewChat,
    handleSelectAgent,
    handleSelectSession,
    sessionKey,
    sessions,
  ]);

  return (
    <>
      <WindowFrame
        controllerRef={chromeRef}
        title={activeAgent ? activeAgent.name : 'AI Chat'}
        icon={<Bot size={14} />}
        active={Boolean(activeAgent)}
        variant="default"
        animated
        headerActions={
          <WindowFrame.NoDrag>
            <button
              type="button"
              onClick={() => void handleToggleAlwaysOnTop()}
              title={isAlwaysOnTop ? 'Always on top: active (click to unpin)' : 'Always on top: inactive (click to pin)'}
              aria-label={isAlwaysOnTop ? 'Always on top: active (click to unpin)' : 'Always on top: inactive (click to pin)'}
              className={`flex size-7 cursor-pointer items-center justify-center rounded-md border border-transparent text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground ${
                isAlwaysOnTop ? 'bg-primary/10 text-foreground hover:bg-primary/20' : ''
              }`}
            >
              <Pin size={13} className={isAlwaysOnTop ? 'fill-current' : undefined} />
            </button>
          </WindowFrame.NoDrag>
        }
        sidebar={{
          panel: (
            <ChatSidebar
              activeAgent={activeAgent}
              activeSessionKey={sessionKey}
              onSelectAgent={handleSelectAgent}
              onSelectSession={handleSelectSession}
              onNewChat={handleNewChat}
              onOpenQuickSearch={() => setQuickSearchOpen(true)}
              resizable
            />
          ),
          title: 'Conversations',
          storageKey: 'ai-chat',
          defaultWidth: 260,
          defaultDocked: true,
        }}
      >
        <div className="flex h-full min-w-0 flex-1 flex-col ">
          <MessageView
            key={`${sessionKey}-${sessionCounter}`}
            standalone
            initialQuery={initialQuery}
            activeAgent={activeAgent}
            sessionKey={sessionKey}
            onNewChat={handleNewChat}
            onSelectSession={(key) => handleSelectSession(key, activeAgent?.id ?? null)}
            onSessionMetaUpdate={handleSessionMetaUpdate}
            onForkSession={(key) => handleSelectSession(key, activeAgent?.id ?? null)}
          />
        </div>
      </WindowFrame>

      <WindowQuickSearch
        items={quickSearchItems}
        open={quickSearchOpen}
        onOpenChange={setQuickSearchOpen}
        placeholder="Rechercher une conversation ou un agent…"
        footerLabel="AI Chat · ⌘K"
      />
    </>
  );
}

export default ChatWindowView;
