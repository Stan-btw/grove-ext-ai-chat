import { useCallback, useRef, useState } from 'react';

export type DictationState = 'idle' | 'recording' | 'transcribing';

/**
 * Dictée vocale push-to-talk : capte le micro en PCM float32, puis transcrit via
 * le serveur STT local (window.grove.stt). Démarre le serveur paresseusement au
 * premier usage, comme le bouton TTS de AiChatView.
 *
 * `toggle(onText)` : 1er appel = démarre l'écoute ; 2e = stoppe, transcrit et
 * remet le texte via `onText`.
 */
export function useDictation(opts?: { language?: string }) {
  const [state, setState] = useState<DictationState>('idle');
  const [error, setError] = useState<string | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef(48000);

  const cleanup = useCallback(() => {
    try {
      procRef.current?.disconnect();
    } catch {
      /* noop */
    }
    procRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }, []);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      sampleRateRef.current = ctx.sampleRate;
      const source = ctx.createMediaStreamSource(stream);
      // ScriptProcessor : capte des blocs PCM float32. Déprécié mais universel et
      // sans worklet à charger. La sortie reste muette (pas de larsen).
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      chunksRef.current = [];
      proc.onaudioprocess = (e) => {
        chunksRef.current.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      };
      source.connect(proc);
      proc.connect(ctx.destination);
      procRef.current = proc;
      setState('recording');

      // Pré-démarrage du serveur STT en tâche de fond pendant que l'utilisateur parle
      void window.grove.stt.getStatus().then((s) => {
        if (!s.running) {
          window.grove.stt.ensureDeps().then(() => window.grove.stt.startServer());
        }
      });
    } catch (e) {
      setError(`Micro inaccessible : ${e instanceof Error ? e.message : e}`);
      setState('idle');
      cleanup();
    }
  }, [cleanup]);

  const stop = useCallback(async (): Promise<string> => {
    const chunks = chunksRef.current;
    const sampleRate = sampleRateRef.current;
    cleanup();
    chunksRef.current = [];

    const total = chunks.reduce((n, c) => n + c.length, 0);
    if (total < sampleRate * 0.2) {
      setState('idle');
      return '';
    }
    const pcm = new Float32Array(total);
    let off = 0;
    for (const c of chunks) {
      pcm.set(c, off);
      off += c.length;
    }

    setState('transcribing');
    try {
      const status = await window.grove.stt.getStatus();
      if (!status.running) {
        const deps = await window.grove.stt.ensureDeps();
        if (!deps.ok) throw new Error(deps.error ?? 'Échec installation deps STT');
        const started = await window.grove.stt.startServer();
        if (!started.ok) throw new Error(started.error ?? 'Impossible de démarrer le serveur STT');
      }
      const r = await window.grove.stt.transcribe(pcm, sampleRate, { language: opts?.language });
      setState('idle');
      return (r.text ?? '').trim();
    } catch (e) {
      setError(`Transcription : ${e instanceof Error ? e.message : e}`);
      setState('idle');
      return '';
    }
  }, [cleanup, opts?.language]);

  /** Bascule écoute ↔ transcription. Passe le texte transcrit à `onText`. */
  const toggle = useCallback(
    async (onText: (text: string) => void) => {
      if (state === 'recording') {
        const text = await stop();
        if (text) onText(text);
      } else if (state === 'idle') {
        await start();
      }
    },
    [state, start, stop]
  );

  return { state, error, toggle, start, stop };
}
