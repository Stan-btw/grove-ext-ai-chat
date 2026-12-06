import { useCallback, useEffect, useRef, useState } from 'react';
import type { GroveAgent } from '../types';
import { buildTurnHistory, findMentionedAgents, resolveNextGroupTurn } from '../model/groupChat';
import { createStreamTracker } from '../model/streamTracker';
import type { MessageItem } from '../types';
import { isOmniAgent, messageId } from '../utils';
import type { useMessageAudio } from './useMessageAudio';

interface UseMessageStreamParams {
  audio: ReturnType<typeof useMessageAudio>;
  activeAgent: GroveAgent | null;
  setMessages: React.Dispatch<React.SetStateAction<MessageItem[]>>;
}

export function useMessageStream({ audio, activeAgent, setMessages }: UseMessageStreamParams) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [toolActivity, setToolActivity] = useState<string | null>(null);
  const stopRequestedRef = useRef(false);
  const activeReqId = useRef<string | null>(null);
  const activeAssistantId = useRef<string | null>(null);
  const trackerRef = useRef(createStreamTracker());
  const activeAgentRef = useRef(activeAgent);
  activeAgentRef.current = activeAgent;
  const audioRef = useRef(audio);
  audioRef.current = audio;

  useEffect(() => {
    const onChunk = (data: {
      id: string;
      text: string;
      done: boolean;
      error?: string;
      replace?: boolean;
    }) => {
      if (data.id !== activeReqId.current || !activeAssistantId.current) return;
      const assistantId = activeAssistantId.current;
      const snap = trackerRef.current.applyChunk(data);

      setMessages((prev) =>
        prev.map((m) =>
          m.id !== assistantId
            ? m
            : data.done
              ? {
                  ...m,
                  content: snap.resolvedText,
                  streaming: false,
                  error: data.error,
                  steps: snap.steps.length ? snap.steps : m.steps,
                  workedSeconds: snap.steps.length ? snap.workedSeconds : m.workedSeconds,
                }
              : { ...m, content: snap.resolvedText, steps: snap.steps.length ? snap.steps : m.steps }
        )
      );

      const curAgent = activeAgentRef.current;
      const curAudio = audioRef.current;
      if (
        !data.done &&
        !data.replace &&
        data.text &&
        curAudio.liveRef.current.active &&
        !snap.hasOpenThink &&
        !isOmniAgent(curAgent)
      ) {
        curAudio.liveRef.current.speakStreamPush(data.text);
      }
      if (data.done) {
        activeReqId.current = null;
        activeAssistantId.current = null;
        setIsStreaming(false);
        setToolActivity(null);
        if (curAudio.liveRef.current.active) {
          if (!isOmniAgent(curAgent)) curAudio.liveRef.current.speakStreamFinish();
        } else if (
          !data.error &&
          curAudio.autoSpeakEnabledRef.current &&
          (curAudio.activeVoiceRef.current || isOmniAgent(curAgent)) &&
          snap.cleanText.trim()
        ) {
          void curAudio.speakResponse(snap.cleanText, curAudio.activeVoiceRef.current);
        }
      }
    };

    const onToolUse = (data: {
      id: string;
      name: string;
      args?: unknown;
      result?: string;
      done: boolean;
    }) => {
      if (data.id !== activeReqId.current) return;
      setToolActivity(data.done ? null : `Using ${data.name.replace(/_/g, ' ')}…`);
      const nextSteps = trackerRef.current.applyToolUse(data);
      const assistantId = activeAssistantId.current;
      if (assistantId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, steps: nextSteps } : m))
        );
      }
    };

    window.grove.ai?.onChunk?.(onChunk);
    window.grove.ai?.onToolUse?.(onToolUse);
    return () => {
      window.grove.ai?.offChunk?.(onChunk);
      window.grove.ai?.offToolUse?.(onToolUse);
    };
  }, [setMessages]);

  const abortActiveRun = useCallback((opts?: { keepLive?: boolean }) => {
    stopRequestedRef.current = true;
    if (activeReqId.current) void window.grove.ai?.cancel?.(activeReqId.current)?.catch(() => {});
    activeReqId.current = null;
    activeAssistantId.current = null;
    trackerRef.current.reset();
    setIsStreaming(false);
    setToolActivity(null);
    audio.stopAutoSpeak();
    if (!opts?.keepLive) {
      audio.liveRef.current.stop();
    }
  }, [audio]);

  const handleStop = useCallback((opts?: { keepLive?: boolean }) => {
    const assistantId = activeAssistantId.current;
    abortActiveRun(opts);
    if (assistantId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false, cancelled: true } : m))
      );
    }
  }, [abortActiveRun, setMessages]);

  const runTurnSequence = useCallback(
    async (params: {
      initialConversation: MessageItem[];
      userText: string;
      candidateGroup: GroveAgent[];
      fallbackAgent: GroveAgent;
      isGroup: boolean;
      maxTurns: number;
      displayName: string;
      sessionKey: string;
      thinkingMode: boolean;
      contextPrefix?: string;
      composerMode: boolean;
    }): Promise<MessageItem[]> => {
      stopRequestedRef.current = false;
      setIsStreaming(true);
      setToolActivity(null);
      audio.stopAutoSpeak();

      let currentConversation = params.initialConversation;
      try {
        const initialMentions = params.isGroup
          ? findMentionedAgents(params.userText, params.candidateGroup)
          : [];
        let nextAgent =
          initialMentions[0] ??
          (params.isGroup ? params.candidateGroup[0] : params.fallbackAgent);

        for (let turn = 0; turn < params.maxTurns && !stopRequestedRef.current; turn++) {
          const targetAgent = nextAgent;
          const assistantItem: MessageItem = {
            id: messageId('assistant'),
            role: 'assistant',
            content: '',
            createdAt: Date.now(),
            streaming: true,
            agentId: targetAgent.id,
            agentName: targetAgent.name,
            agentIcon: targetAgent.icon,
            agentAvatarColor: targetAgent.avatarColor ?? undefined,
            agentBackend: targetAgent.backend,
          };
          currentConversation = [...currentConversation, assistantItem];
          setMessages(currentConversation);

          const requestId = messageId('msg');
          activeReqId.current = requestId;
          activeAssistantId.current = assistantItem.id;
          trackerRef.current.reset();
          if (audio.liveRef.current.active && turn === 0 && !isOmniAgent(targetAgent)) {
            audio.liveRef.current.speakStreamStart(audio.activeVoiceRef.current);
          }

          const history = buildTurnHistory({
            conversation: currentConversation,
            assistantId: assistantItem.id,
            targetAgent,
            isGroup: params.isGroup,
            candidateGroup: params.candidateGroup,
            displayName: params.displayName,
          });

          let generatedContent = '';
          try {
            const result = await window.grove.ai.chat(requestId, 'chat', history, {
              agent: targetAgent,
              sessionKey: params.sessionKey,
              thinking: params.thinkingMode,
              context: params.contextPrefix,
              composer: params.composerMode,
            });
            if (!result.ok) {
              const wasCancelled = result.error === 'Request aborted';
              currentConversation = currentConversation.map((m) =>
                m.id === assistantItem.id
                  ? { ...m, streaming: false, cancelled: wasCancelled, error: wasCancelled ? undefined : result.error }
                  : m
              );
              setMessages(currentConversation);
              if (wasCancelled) break;
            } else {
              const fin = trackerRef.current.finalize(assistantItem.content);
              generatedContent = fin.generatedContent;
              currentConversation = currentConversation.map((m) =>
                m.id === assistantItem.id
                  ? {
                      ...m,
                      streaming: false,
                      content: fin.generatedContent,
                      steps: fin.finalSteps ?? m.steps,
                      workedSeconds: fin.workedSeconds ?? m.workedSeconds,
                    }
                  : m
              );
              setMessages(currentConversation);
            }
          } catch (cause) {
            const msg =
              cause instanceof Error && cause.message
                ? cause.message
                : `Could not reach ${targetAgent.name}. Check Settings → AI.`;
            currentConversation = currentConversation.map((m) =>
              m.id === assistantItem.id ? { ...m, streaming: false, error: msg } : m
            );
            setMessages(currentConversation);
            break;
          } finally {
            if (activeReqId.current === requestId) {
              activeReqId.current = null;
              activeAssistantId.current = null;
            }
          }

          if (!params.isGroup || stopRequestedRef.current) break;
          const nextStep = resolveNextGroupTurn({
            generatedContent,
            targetAgent,
            candidateGroup: params.candidateGroup,
            turn,
          });
          nextAgent = nextStep.nextAgent;
          if (nextStep.shouldStop) break;
        }
      } finally {
        setIsStreaming(false);
        setToolActivity(null);
        if (audio.liveRef.current.active && !isOmniAgent(activeAgentRef.current)) {
          audio.liveRef.current.speakStreamFinish();
        }
      }
      return currentConversation;
    },
    [audio, setMessages]
  );

  return {
    isStreaming,
    toolActivity,
    isRunning: () => Boolean(activeReqId.current),
    abortActiveRun,
    handleStop,
    runTurnSequence,
  };
}
