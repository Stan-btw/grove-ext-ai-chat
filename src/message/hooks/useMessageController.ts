import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { stableChatSessionKey } from '../../ui/aiChatSessions';
import type { GroveAgent } from '../types';
import { executeSlashCommand } from '../model/runSlashCommand';
import { forgetMessageSession, loadMessageSession, saveMessageSession } from '../sessions';
import type { MessageItem, MessageViewProps } from '../types';
import { estimateMessageTokens, messageId } from '../utils';
import { useMessageAgents } from './useMessageAgents';
import { useMessageAttachments } from './useMessageAttachments';
import { useMessageAudio } from './useMessageAudio';
import { useMessageStream } from './useMessageStream';

export type ActiveDialog = 'sessions' | 'agents' | 'commands' | 'status' | null;

export function useMessageController({
  initialAgentId,
  initialQuery,
  initialAttachPath,
  onChromeChange,
  activeAgent: propActiveAgent,
  sessionKey: propSessionKey,
  contextPrefix,
  injectedMessage,
  composer: composerMode = false,
  onSessionMetaUpdate,
  onNewChat,
  onSelectSession: propOnSelectSession,
}: MessageViewProps) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog>(null);
  const [input, setInput] = useState('');

  const agentState = useMessageAgents({ initialAgentId, propActiveAgent, onNotice: setNotice });
  const { activeAgent, agents, participants, isGroup, displayName } = agentState;

  const [sessionKey, setSessionKey] = useState(
    () =>
      propSessionKey ||
      stableChatSessionKey(['message', initialAgentId ?? propActiveAgent?.id ?? 'default', String(Date.now())])
  );
  const [messages, setMessages] = useState<MessageItem[]>(() =>
    propSessionKey ? loadMessageSession(propSessionKey).messages : []
  );

  const attachmentsState = useMessageAttachments(setError);
  const sendRef = useRef<(text: string) => void>(() => {});
  const initialSent = useRef(false);
  const stateRef = useRef({ messages, sessionKey, isGroup, participants });
  stateRef.current = { messages, sessionKey, isGroup, participants };

  const persistSession = useCallback(
    (key: string, msgs: MessageItem[], agent: GroveAgent | null, groupMeta?: { groupMode?: boolean; groupAgentIds?: string[] }) => {
      saveMessageSession(key, msgs, agent, groupMeta);
      if (!onSessionMetaUpdate) return;
      const firstUser = msgs.find((m) => m.role === 'user');
      const src = firstUser?.content.trim() ?? '';
      const title = src ? src.slice(0, 60).replace(/\s+/g, ' ') : firstUser?.images?.length ? 'Image' : 'New conversation';
      onSessionMetaUpdate({
        title,
        preview: src ? src.slice(0, 120).replace(/\s+/g, ' ') : title,
        savedAt: Date.now(),
        messageCount: msgs.length,
        agentId: agent?.id,
        agentName: agent?.name,
        model: agent?.model,
      });
    },
    [onSessionMetaUpdate]
  );

  const interruptRef = useRef<() => void>(() => {});
  const audio = useMessageAudio({
    activeAgent,
    contextPrefix,
    getMessages: useCallback(() => stateRef.current.messages, []),
    commitOmniConversation: useCallback(
      (nextMsgs, agent, persist) => {
        setMessages(nextMsgs);
        if (!persist) return;
        const s = stateRef.current;
        persistSession(s.sessionKey, nextMsgs, agent, { groupMode: s.isGroup, groupAgentIds: s.participants.map((a) => a.id) });
      },
      [persistSession]
    ),
    onAppendDictation: useCallback((t) => setInput((p) => (p ? `${p} ${t}` : t)), []),
    onSendLiveTranscript: useCallback((t) => sendRef.current(t), []),
    onInterruptLive: useCallback(() => interruptRef.current(), []),
  });

  const stream = useMessageStream({ audio, activeAgent, setMessages });
  interruptRef.current = () => {
    stream.abortActiveRun({ keepLive: true });
  };

  useEffect(() => {
    onChromeChange?.({
      agent: activeAgent,
      isStreaming: stream.isStreaming,
      groupMode: isGroup,
      groupAgents: participants,
      participants,
      estimatedTokens: estimateMessageTokens(messages, activeAgent?.systemPrompt),
      onOpenParticipants: () => setActiveDialog('agents'),
    });
  }, [activeAgent, stream.isStreaming, isGroup, participants, messages, onChromeChange]);

  useEffect(() => {
    if (!sessionKey || stream.isStreaming || !messages.some((m) => m.role === 'user')) return;
    persistSession(sessionKey, messages, activeAgent, { groupMode: isGroup, groupAgentIds: participants.map((a) => a.id) });
  }, [activeAgent, isGroup, stream.isStreaming, messages, participants, sessionKey, persistSession]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const resetConversation = useCallback(
    (agent: GroveAgent | null) => {
      stream.abortActiveRun();
      setMessages([]);
      attachmentsState.clearAttachments();
      setInput('');
      setError(null);
      setSessionKey(stableChatSessionKey(['message', agent?.id ?? 'default', String(Date.now())]));
    },
    [attachmentsState, stream]
  );

  const handleSelectSession = useCallback(
    (key: string) => {
      setActiveDialog(null);
      propOnSelectSession?.(key);
      if (key === stateRef.current.sessionKey) return;
      const loaded = loadMessageSession(key);
      stream.abortActiveRun();
      setMessages(loaded.messages);
      attachmentsState.clearAttachments();
      setInput('');
      setError(null);
      setSessionKey(key);

      const meta = loaded.meta as { groupMode?: boolean; groupAgentIds?: string[]; agentId?: string | null } | null;
      if (meta?.groupMode && Array.isArray(meta.groupAgentIds) && meta.groupAgentIds.length > 0) {
        const restored = meta.groupAgentIds.map((id) => agents.find((a) => a.id === id)).filter((a): a is GroveAgent => Boolean(a));
        if (restored.length > 0) {
          agentState.setParticipants(restored);
          return;
        }
      }
      const sessionAgent = meta?.agentId ? agents.find((a) => a.id === meta.agentId) : null;
      if (sessionAgent) agentState.setParticipants([sessionAgent]);
    },
    [agentState, agents, attachmentsState, propOnSelectSession, stream]
  );

  useEffect(() => {
    if (propSessionKey && propSessionKey !== stateRef.current.sessionKey) handleSelectSession(propSessionKey);
  }, [propSessionKey, handleSelectSession]);

  const runSlashCommand = useCallback(
    (line: string) =>
      executeSlashCommand(line, {
        activeAgent,
        agents,
        participants,
        isGroup,
        messages,
        settings: agentState.settings,
        isRunning: stream.isRunning(),
        agentDialogueEnabled: agentState.agentDialogueEnabled,
        maxDialogueTurns: agentState.maxDialogueTurns,
        setParticipants: agentState.setParticipants,
        setAgentDialogueEnabled: agentState.setAgentDialogueEnabled,
        setMaxDialogueTurns: agentState.setMaxDialogueTurns,
        setThinkingMode: agentState.setThinkingMode,
        onNewConversation: () => (onNewChat ? onNewChat() : resetConversation(activeAgent)),
        onClearConversation: () => {
          if (sessionKey) forgetMessageSession(sessionKey);
          stream.abortActiveRun();
          setMessages([]);
          attachmentsState.clearAttachments();
          setInput('');
          setError(null);
        },
        onSelectSoleAgent: agentState.handleSelectSoleAgent,
        onRemoveParticipant: agentState.handleRemoveParticipant,
        onStop: stream.handleStop,
        openDialog: setActiveDialog,
        setNotice,
        setError,
      }),
    [activeAgent, agentState, agents, attachmentsState, isGroup, messages, onNewChat, participants, resetConversation, sessionKey, stream]
  );

  const handleSend = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? input).trim();
      if (runSlashCommand(text)) {
        setInput('');
        return;
      }
      const staged = overrideText ? [] : attachmentsState.attachments;
      if ((!text && staged.length === 0) || stream.isStreaming || stream.isRunning()) return;
      if (!activeAgent && agents.length === 0) {
        setError('No agent is available yet. Open Settings → AI to configure one.');
        return;
      }

      const userItem: MessageItem = {
        id: messageId('user'),
        role: 'user',
        content: text,
        images: staged.filter((i) => i.kind === 'image').map((i) => i.value),
        documents: staged.filter((i) => i.kind === 'document').map((i) => ({ name: i.name, value: i.value })),
        createdAt: Date.now(),
      };

      const candidateGroup = participants.length > 0 ? participants : activeAgent ? [activeAgent] : agents;
      const initialConversation = [...messages, userItem];
      setMessages(initialConversation);
      setInput('');
      attachmentsState.clearAttachments();
      setError(null);
      persistSession(stateRef.current.sessionKey, initialConversation, activeAgent, { groupMode: isGroup, groupAgentIds: participants.map((a) => a.id) });

      const maxTurns = !isGroup ? 1 : !agentState.agentDialogueEnabled ? Math.min(candidateGroup.length, 2) : agentState.maxDialogueTurns;
      const finalConversation = await stream.runTurnSequence({
        initialConversation,
        userText: text,
        candidateGroup,
        fallbackAgent: activeAgent ?? agents[0],
        isGroup,
        maxTurns,
        displayName,
        sessionKey: stateRef.current.sessionKey,
        thinkingMode: agentState.thinkingMode,
        contextPrefix,
        composerMode,
      });

      persistSession(stateRef.current.sessionKey, finalConversation, activeAgent, { groupMode: isGroup, groupAgentIds: participants.map((a) => a.id) });
    },
    [activeAgent, agentState.agentDialogueEnabled, agentState.maxDialogueTurns, agentState.thinkingMode, agents, attachmentsState, composerMode, contextPrefix, displayName, input, isGroup, messages, participants, persistSession, runSlashCommand, stream]
  );

  sendRef.current = (text: string) => void handleSend(text);

  const lastInjectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!injectedMessage || lastInjectedIdRef.current === injectedMessage.id) return;
    lastInjectedIdRef.current = injectedMessage.id;
    sendRef.current(injectedMessage.content);
  }, [injectedMessage]);

  useEffect(() => {
    const query = initialQuery?.trim();
    if (!query || initialSent.current || !activeAgent) return;
    initialSent.current = true;
    void handleSend(query);
  }, [activeAgent, handleSend, initialQuery]);

  const attachLocalPath = useCallback(
    async (filePath: string) => {
      const result = await attachmentsState.addLocalFileAttachment(filePath);
      if (result.attached) {
        setNotice(`Pièce jointe ajoutée : ${result.name}`);
      } else if (filePath.trim()) {
        setInput((prev) => (prev.trim() ? `${prev}\n${filePath}` : filePath));
        setNotice(`Chemin ajouté au message : ${result.name}`);
      }
    },
    [attachmentsState]
  );

  const initialAttachedRef = useRef(false);
  useEffect(() => {
    const target = initialAttachPath?.trim();
    if (!target || initialAttachedRef.current) return;
    initialAttachedRef.current = true;
    void attachLocalPath(target);
  }, [attachLocalPath, initialAttachPath]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    listen<{ path?: string }>('grove://message-attach-file', ({ payload }) => {
      if (!active || !payload?.path) return;
      void attachLocalPath(payload.path);
    })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [attachLocalPath]);

  return {
    agents,
    participants,
    activeAgent,
    isGroup,
    displayName,
    sessionKey,
    messages,
    input,
    setInput,
    isStreaming: stream.isStreaming,
    toolActivity: stream.toolActivity,
    error,
    setError,
    notice,
    setNotice,
    activeDialog,
    setActiveDialog,
    thinkingMode: agentState.thinkingMode,
    toggleThinking: agentState.toggleThinking,
    attachments: attachmentsState.attachments,
    addAttachments: attachmentsState.addAttachments,
    removeAttachment: attachmentsState.removeAttachment,
    audio,
    handleSend,
    handleStop: stream.handleStop,
    handleSelectSession,
    handleSelectAgent: (agent: GroveAgent) => {
      agentState.setParticipants([agent]);
      resetConversation(agent);
    },
    handleSelectSoleAgent: agentState.handleSelectSoleAgent,
    handleAddParticipant: agentState.handleAddParticipant,
    handleRemoveParticipant: agentState.handleRemoveParticipant,
    handleNewConversation: () => (onNewChat ? onNewChat() : resetConversation(activeAgent)),
    handlePaletteCommand: (line: string) => {
      setActiveDialog(null);
      runSlashCommand(line);
    },
  };
}
