import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GroveAgent, GroveSettings } from '../types';
import { cacheDefaultAgent, resolveDefaultAgent } from '../../lib/defaultAgent';
import { writeLocalPref } from '../model/runSlashCommand';
import { firstName } from '../utils';

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === 'true';
  } catch {
    return fallback;
  }
}

export function useMessageAgents(params: {
  initialAgentId?: string;
  propActiveAgent?: GroveAgent | null;
  onNotice: (msg: string) => void;
}) {
  const { initialAgentId, propActiveAgent, onNotice } = params;
  const [settings, setSettings] = useState<GroveSettings | null>(null);
  const [agents, setAgents] = useState<GroveAgent[]>([]);
  const [participants, setParticipants] = useState<GroveAgent[]>(() =>
    propActiveAgent ? [propActiveAgent] : []
  );
  const [agentDialogueEnabled, setAgentDialogueEnabled] = useState(() =>
    readBoolPref('grove:message:agentDialogue', true)
  );
  const [maxDialogueTurns, setMaxDialogueTurns] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem('grove:message:maxDialogueTurns') || '4', 10);
      return isNaN(saved) ? 4 : Math.min(Math.max(saved, 2), 6);
    } catch {
      return 4;
    }
  });
  const [thinkingMode, setThinkingMode] = useState(() =>
    readBoolPref('grove:message:thinking', true)
  );

  useEffect(() => {
    let mounted = true;
    window.grove.settings.get().then((v) => mounted && setSettings(v)).catch(() => {});
    const onSettings = (v: GroveSettings) => setSettings(v);
    window.grove.settings.onChanged?.(onSettings);
    const loadAgents = () => {
      window.grove.agents
        ?.list?.()
        .then((list) => mounted && Array.isArray(list) && setAgents(list))
        .catch(() => {});
    };
    loadAgents();
    window.grove.agents?.onChanged?.(loadAgents);
    return () => {
      mounted = false;
      window.grove.settings.offChanged?.(onSettings);
      window.grove.agents?.offChanged?.(loadAgents);
    };
  }, []);

  useEffect(() => {
    if (!propActiveAgent) return;
    setParticipants((curr) =>
      curr.length === 1 && curr[0]?.id === propActiveAgent.id ? curr : [propActiveAgent]
    );
  }, [propActiveAgent]);

  useEffect(() => {
    if (agents.length === 0) return;
    const globalDefault = resolveDefaultAgent(agents, settings?.defaultAgentId);
    if (globalDefault) {
      cacheDefaultAgent({
        id: globalDefault.id,
        name: globalDefault.name,
        icon: globalDefault.icon,
        voiceId: globalDefault.voiceId,
      });
    }
    setParticipants((curr) => {
      if (propActiveAgent) return [propActiveAgent];
      if (curr.length > 0) return curr.map((p) => agents.find((a) => a.id === p.id) ?? p);
      const initial = resolveDefaultAgent(
        agents,
        initialAgentId,
        settings?.defaultAgentId,
        settings?.launcherAiAgentId
      );
      return initial ? [initial] : [];
    });
  }, [agents, settings, initialAgentId, propActiveAgent]);

  const activeAgent = participants[0] ?? propActiveAgent ?? null;
  const isGroup = participants.length > 1;
  const displayName = useMemo(() => firstName(settings?.userName), [settings?.userName]);

  const handleAddParticipant = useCallback(
    (agent: GroveAgent) => {
      setParticipants((prev) => (prev.some((a) => a.id === agent.id) ? prev : [...prev, agent]));
      onNotice(`${agent.name} a été ajouté à la conversation.`);
    },
    [onNotice]
  );

  const handleRemoveParticipant = useCallback(
    (agentId: string) => {
      let removedName = '';
      setParticipants((prev) => {
        const found = prev.find((a) => a.id === agentId);
        if (found) removedName = found.name;
        const next = prev.filter((a) => a.id !== agentId);
        if (next.length > 0) return next;
        const fallback = resolveDefaultAgent(agents, settings?.defaultAgentId);
        return fallback ? [fallback] : [];
      });
      onNotice(removedName ? `${removedName} a été retiré de la conversation.` : 'Participant retiré.');
    },
    [agents, settings?.defaultAgentId, onNotice]
  );

  const handleSelectSoleAgent = useCallback(
    (agent: GroveAgent) => {
      setParticipants([agent]);
      onNotice(`Conversation solo avec ${agent.name}.`);
    },
    [onNotice]
  );

  const toggleThinking = useCallback(() => {
    setThinkingMode((prev) => {
      const next = !prev;
      writeLocalPref('grove:message:thinking', String(next));
      return next;
    });
  }, []);

  return {
    settings,
    agents,
    participants,
    setParticipants,
    activeAgent,
    isGroup,
    displayName,
    agentDialogueEnabled,
    setAgentDialogueEnabled,
    maxDialogueTurns,
    setMaxDialogueTurns,
    thinkingMode,
    setThinkingMode,
    toggleThinking,
    handleAddParticipant,
    handleRemoveParticipant,
    handleSelectSoleAgent,
  };
}
