import { useCallback, useEffect, useState } from 'react';
import {
  registerSessionInIndex,
  stableChatSessionKey,
  writeChatSessionMeta,
} from '../../ui/aiChatSessions';
import {
  getDefaultAgentFallbackId,
  getDefaultAgentFallbackName,
  resolveAgentId,
} from '../../lib/defaultAgent';
import type { GroveAgent } from '../../types';

export interface UseChatWorkspaceOptions {
  initialAgentId?: string | null;
  initialSessionKey?: string | null;
  scopePrefix?: string;
  onAgentChange?: (agent: GroveAgent | null) => void;
  onSessionChange?: (sessionKey: string) => void;
}

/**
 * Shared agent + session navigation state used by both `ChatWindowView` (?mode=ai)
 * and `DashboardChatView` (Dashboard Agent Chat tab).
 */
export function useChatWorkspace({
  initialAgentId,
  initialSessionKey,
  scopePrefix = 'ai-window',
  onAgentChange,
  onSessionChange,
}: UseChatWorkspaceOptions = {}) {
  const [activeAgent, setActiveAgent] = useState<GroveAgent | null>(null);
  const [sessionKey, setSessionKey] = useState<string>(
    () => initialSessionKey || stableChatSessionKey([scopePrefix, initialAgentId || 'default'])
  );
  const [sessionCounter, setSessionCounter] = useState(0);

  const loadAgent = useCallback((targetId?: string | null) => {
    if (!window.grove?.agents?.list) return;
    Promise.all([
      window.grove.agents.list(),
      window.grove.settings.get().catch(() => null),
    ])
      .then(([agents, settings]) => {
        if (!agents || agents.length === 0) {
          setActiveAgent(null);
          return;
        }
        const resolvedId = resolveAgentId(agents, targetId, settings?.defaultAgentId);
        setActiveAgent(agents.find((agent) => agent.id === resolvedId) ?? null);
      })
      .catch(() => setActiveAgent(null));
  }, []);

  useEffect(() => {
    loadAgent(initialAgentId);
  }, [initialAgentId, loadAgent]);

  useEffect(() => {
    const onChanged = () => loadAgent(activeAgent?.id ?? initialAgentId);
    window.grove?.agents?.onChanged?.(onChanged);
    return () => {
      window.grove?.agents?.offChanged?.(onChanged);
    };
  }, [activeAgent?.id, initialAgentId, loadAgent]);

  useEffect(() => {
    onAgentChange?.(activeAgent);
  }, [activeAgent, onAgentChange]);

  useEffect(() => {
    if (sessionKey) {
      registerSessionInIndex(sessionKey);
      onSessionChange?.(sessionKey);
    }
  }, [sessionKey, onSessionChange]);

  const handleSelectAgent = useCallback(
    (agent: GroveAgent) => {
      setActiveAgent(agent);
      setSessionKey(stableChatSessionKey([scopePrefix, agent.id, String(Date.now())]));
      setSessionCounter((c) => c + 1);
    },
    [scopePrefix]
  );

  const handleSelectSession = useCallback(
    (key: string, targetAgentId: string | null) => {
      setSessionKey(key);
      setSessionCounter((c) => c + 1);
      if (targetAgentId && targetAgentId !== activeAgent?.id && window.grove?.agents?.list) {
        window.grove.agents
          .list()
          .then((agents: GroveAgent[]) => {
            const found = agents.find((a) => a.id === targetAgentId);
            if (found) setActiveAgent(found);
          })
          .catch(() => {});
      }
    },
    [activeAgent?.id]
  );

  const handleNewChat = useCallback(() => {
    setSessionKey(
      stableChatSessionKey([scopePrefix, activeAgent?.id || 'default', String(Date.now())])
    );
    setSessionCounter((c) => c + 1);
  }, [activeAgent?.id, scopePrefix]);

  const handleSessionMetaUpdate = useCallback(
    (meta: {
      title: string;
      preview: string;
      savedAt: number;
      messageCount: number;
      agentId?: string | null;
      agentName?: string;
      model?: string;
    }) => {
      if (!sessionKey) return;
      writeChatSessionMeta(sessionKey, {
        ...meta,
        agentId: activeAgent?.id ?? meta.agentId ?? getDefaultAgentFallbackId(),
        agentName:
          activeAgent?.name ??
          (meta.agentName && meta.agentName !== 'Unknown'
            ? meta.agentName
            : getDefaultAgentFallbackName()),
        model: activeAgent?.model ?? meta.model,
      });
    },
    [activeAgent?.id, activeAgent?.model, activeAgent?.name, sessionKey]
  );

  return {
    activeAgent,
    sessionKey,
    sessionCounter,
    handleSelectAgent,
    handleSelectSession,
    handleNewChat,
    handleSessionMetaUpdate,
  };
}
