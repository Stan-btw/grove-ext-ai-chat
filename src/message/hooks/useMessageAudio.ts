import { useCallback, useEffect, useRef, useState } from 'react';
import { useDictation } from '../../hooks/useDictation';
import { useLiveVoice } from '../../hooks/useLiveVoice';
import { dictationLanguage } from '../../lib/agentLanguages';
import { stripMarkdownForTts } from '../../lib/ttsTextCleaner';
import type { GroveAgent, VoiceConfig } from '../types';
import { useVoicesData } from '../../hooks/useVoicesData';
import { writeLocalPref } from '../model/runSlashCommand';
import type { MessageItem } from '../types';
import { isOmniAgent, messageId } from '../utils';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function playAudioWav(
  wav: ArrayBuffer,
  cancelRef?: React.MutableRefObject<(() => void) | null>
): Promise<void> {
  return new Promise<void>((resolve) => {
    const ctx = new AudioContext();
    const done = () => {
      if (cancelRef) cancelRef.current = null;
      try { void ctx.close(); } catch { /* noop */ }
      resolve();
    };
    ctx.decodeAudioData(wav).then((decoded) => {
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.connect(ctx.destination);
      src.onended = done;
      src.start(0);
      if (cancelRef) {
        cancelRef.current = () => {
          try { src.stop(); } catch { /* noop */ }
          done();
        };
      }
    }, done);
  });
}

interface UseMessageAudioParams {
  activeAgent: GroveAgent | null;
  contextPrefix?: string;
  getMessages: () => MessageItem[];
  commitOmniConversation: (messages: MessageItem[], agent: GroveAgent, persist?: boolean) => void;
  onAppendDictation: (text: string) => void;
  onSendLiveTranscript: (text: string) => void;
  onInterruptLive?: () => void;
}

export function useMessageAudio({
  activeAgent,
  contextPrefix,
  getMessages,
  commitOmniConversation,
  onAppendDictation,
  onSendLiveTranscript,
  onInterruptLive,
}: UseMessageAudioParams) {
  const [autoSpeakEnabled, setAutoSpeakEnabled] = useState(() => {
    try {
      return localStorage.getItem('grove:message:autoSpeak') === 'true';
    } catch {
      return false;
    }
  });
  const [isAutoSpeaking, setIsAutoSpeaking] = useState(false);
  const cancelAutoSpeakRef = useRef<(() => void) | null>(null);

  const activeAgentRef = useRef(activeAgent);
  activeAgentRef.current = activeAgent;
  const autoSpeakEnabledRef = useRef(autoSpeakEnabled);
  autoSpeakEnabledRef.current = autoSpeakEnabled;

  const { voices } = useVoicesData();
  const activeVoice =
    voices.find((v) => v.id === activeAgent?.voiceId) ??
    voices.find((v) => v.isDefault) ??
    voices[0] ??
    null;
  const activeVoiceRef = useRef(activeVoice);
  activeVoiceRef.current = activeVoice;

  const handleOmniAudio = useCallback(
    async (pcm: Float32Array, sampleRate: number): Promise<ArrayBuffer | null> => {
      const agent = activeAgentRef.current;
      if (!agent) return null;

      const userItem: MessageItem = {
        id: messageId('user'),
        role: 'user',
        content: '🎙️ [Message vocal]',
        createdAt: Date.now(),
      };
      const assistantItem: MessageItem = {
        id: messageId('assistant'),
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        streaming: true,
        agentId: agent.id,
        agentName: agent.name,
        agentIcon: agent.icon,
        agentAvatarColor: agent.avatarColor ?? undefined,
        agentBackend: agent.backend,
      };

      const prev = getMessages();
      let current = [...prev, userItem, assistantItem];
      commitOmniConversation(current, agent, false);

      try {
        const status = await window.grove.omni.getStatus();
        if (!status.running) await window.grove.omni.startServer();

        const history = prev
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content }));

        const fullPrompt = [contextPrefix, agent.systemPrompt].filter(Boolean).join('\n\n');
        const reply = await window.grove.omni.chat({
          pcm,
          sampleRate,
          systemPrompt: fullPrompt || undefined,
          language: agent.language ?? 'fr',
          history,
        });

        current = current.map((m) =>
          m.id === assistantItem.id ? { ...m, streaming: false, content: reply.text || '(audio)' } : m
        );
        commitOmniConversation(current, agent, true);
        return reply.audioWavBase64 ? base64ToArrayBuffer(reply.audioWavBase64) : null;
      } catch (e) {
        const errorMsg = e instanceof Error ? e.message : String(e);
        current = current.map((m) =>
          m.id === assistantItem.id ? { ...m, streaming: false, error: `Omni : ${errorMsg}` } : m
        );
        commitOmniConversation(current, agent, false);
        throw e;
      }
    },
    [commitOmniConversation, contextPrefix, getMessages]
  );

  const dictation = useDictation({ language: dictationLanguage(activeAgent?.language) });
  const live = useLiveVoice({
    language: dictationLanguage(activeAgent?.language),
    isOmni: isOmniAgent(activeAgent),
    onOmniAudio: handleOmniAudio,
    onInterrupt: onInterruptLive,
  });
  const liveRef = useRef(live);
  liveRef.current = live;

  const stopAutoSpeak = useCallback(() => {
    try {
      cancelAutoSpeakRef.current?.();
    } catch {
      /* noop */
    }
    cancelAutoSpeakRef.current = null;
    setIsAutoSpeaking(false);
  }, []);

  const speakResponse = useCallback(
    async (rawText: string, voice?: VoiceConfig | null) => {
      stopAutoSpeak();
      const cleanText = stripMarkdownForTts(rawText);
      if (!cleanText) return;

      const agent = activeAgentRef.current;
      if (isOmniAgent(agent)) {
        try {
          setIsAutoSpeaking(true);
          const status = await window.grove.omni.getStatus();
          if (!status.running) await window.grove.omni.startServer();
          const reply = await window.grove.omni.chat({
            text: cleanText,
            systemPrompt: agent?.systemPrompt,
            language: agent?.language ?? 'fr',
          });
          if (reply.audioWavBase64) {
            await playAudioWav(base64ToArrayBuffer(reply.audioWavBase64), cancelAutoSpeakRef);
          }
        } catch {
          /* noop */
        } finally {
          setIsAutoSpeaking(false);
          cancelAutoSpeakRef.current = null;
        }
        return;
      }

      if (!voice) return;
      try {
        const status = await window.grove.tts.getStatus();
        if (!status.running) {
          const deps = await window.grove.tts.ensureDeps();
          if (!deps.ok) return;
          const started = await window.grove.tts.startServer({ model: voice.model });
          if (!started.ok) return;
        }
        setIsAutoSpeaking(true);
        cancelAutoSpeakRef.current = window.grove.tts.synthesizeStream(
          {
            text: cleanText,
            model: voice.model,
            speaker: voice.speaker,
            temperature: voice.temperature ?? 0.6,
            topP: voice.topP ?? 0.8,
            seed: voice.seed,
            refAudio: voice.cloneAudioData,
            refText: voice.cloneRefText,
            instruct: voice.instruct,
            speed: voice.speed,
            language: voice.language,
            maxPauseMs: voice.maxPauseMs ?? null,
          },
          {
            onFirstAudio: () => setIsAutoSpeaking(true),
            onEnd: () => {
              cancelAutoSpeakRef.current = null;
              setIsAutoSpeaking(false);
            },
            onError: () => {
              cancelAutoSpeakRef.current = null;
              setIsAutoSpeaking(false);
            },
          }
        );
      } catch {
        setIsAutoSpeaking(false);
        cancelAutoSpeakRef.current = null;
      }
    },
    [stopAutoSpeak]
  );

  const toggleAutoSpeak = useCallback(() => {
    if (isAutoSpeaking) {
      stopAutoSpeak();
      return;
    }
    setAutoSpeakEnabled((prev) => {
      const next = !prev;
      writeLocalPref('grove:message:autoSpeak', String(next));
      return next;
    });
  }, [isAutoSpeaking, stopAutoSpeak]);

  const handleToggleDictation = useCallback(() => {
    void dictation.toggle(onAppendDictation);
  }, [dictation, onAppendDictation]);

  const handleToggleLive = useCallback(
    (onBeforeStart?: () => void) => {
      if (live.active) {
        live.stop();
      } else {
        onBeforeStart?.();
        void live.start(onSendLiveTranscript, activeVoiceRef.current);
      }
    },
    [live, onSendLiveTranscript]
  );

  useEffect(
    () => () => {
      liveRef.current.stop();
      stopAutoSpeak();
    },
    [stopAutoSpeak]
  );

  return {
    dictation,
    live,
    liveRef,
    activeVoiceRef,
    autoSpeakEnabled,
    autoSpeakEnabledRef,
    isAutoSpeaking,
    speakResponse,
    stopAutoSpeak,
    toggleAutoSpeak,
    handleToggleDictation,
    handleToggleLive,
  };
}
