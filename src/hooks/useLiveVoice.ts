import { useCallback, useRef, useState } from 'react';
import type { VoiceConfig } from '../types';

export type LivePhase =
  | 'idle'
  | 'calibrating'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

/**
 * Conversation vocale mains-libres (« mode live »). Tour de parole strict pour
 * éviter l'écho (l'agent ne s'entend pas lui-même) :
 *
 *   écoute (VAD énergie) → fin de phrase → transcription → onUtterance(texte)
 *   → [l'appelant envoie au LLM] → speakReply(réponse, voix) → réécoute
 *
 * VAD par énergie avec calibrage du bruit ambiant (validé dans le jouet
 * voice_chat.py). Le micro reste ouvert toute la session mais n'écoute que
 * pendant la phase 'listening'.
 */
// Découpe un tampon de texte en phrases complètes pour la lecture au fil de
// l'eau. Ne coupe que sur une ponctuation finale SUIVIE d'un espace/retour (ou
// d'un retour ligne), pour ne pas casser « 3.14 » ni découper une phrase dont
// la fin n'est pas encore arrivée dans le stream — le reste est gardé pour le
// prochain delta.
function extractSentences(buffer: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  let i = 0;
  while (i < buffer.length) {
    const c = buffer[i];
    const isPunct = c === '.' || c === '!' || c === '?' || c === '…';
    if (c === '\n' || isPunct) {
      let j = i;
      while (j + 1 < buffer.length && '.!?…'.includes(buffer[j + 1])) j++;
      while (j + 1 < buffer.length && '"\'’”»)]'.includes(buffer[j + 1])) j++;
      const after = buffer[j + 1];
      if (c === '\n') {
        const seg = buffer.slice(start, j + 1).trim();
        if (seg) sentences.push(seg);
        start = j + 1;
        i = j + 1;
        continue;
      }
      if (after === undefined) break; // fin de phrase peut-être incomplète → attendre
      if (/\s/.test(after)) {
        const seg = buffer.slice(start, j + 1).trim();
        if (seg) sentences.push(seg);
        start = j + 1;
        i = j + 1;
        continue;
      }
    }
    i++;
  }
  return { sentences, rest: buffer.slice(start) };
}

export function useLiveVoice(opts?: {
  language?: string;
  isOmni?: boolean;
  onOmniAudio?: (pcm: Float32Array, sampleRate: number) => Promise<ArrayBuffer | null | void>;
  onInterrupt?: () => void;
}) {
  const [phase, setPhase] = useState<LivePhase>('idle');
  const [error, setError] = useState<string | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const cancelTtsRef = useRef<(() => void) | null>(null);

  // Lu/écrit dans le callback audio (temps réel) → refs, pas de state.
  const phaseRef = useRef<LivePhase>('idle');
  const sampleRateRef = useRef(48000);
  const onUtteranceRef = useRef<((text: string) => void) | null>(null);
  const langRef = useRef(opts?.language);
  langRef.current = opts?.language;
  const isOmniRef = useRef(opts?.isOmni ?? false);
  isOmniRef.current = opts?.isOmni ?? false;
  const onOmniAudioRef = useRef(opts?.onOmniAudio);
  onOmniAudioRef.current = opts?.onOmniAudio;
  const onInterruptRef = useRef(opts?.onInterrupt);
  onInterruptRef.current = opts?.onInterrupt;

  // ── Lecture en streaming (phrase par phrase, au fil du LLM) ───────────────
  const voiceRef = useRef<VoiceConfig | null | undefined>(null);
  const ttsBufRef = useRef(''); // texte reçu pas encore segmenté
  const ttsQueueRef = useRef<string[]>([]); // phrases prêtes à lire, en ordre
  const ttsPlayingRef = useRef(false); // un worker de lecture tourne
  const ttsEndedRef = useRef(false); // le LLM a fini d'émettre
  const ttsServerRef = useRef<Promise<void> | null>(null); // démarrage serveur (1×)
  const pumpRef = useRef<() => void>(() => {});

  const vad = useRef({
    startThr: 0.02,
    stopThr: 0.01,
    echoRms: 0.02,
    bargeSec: 0,
    calib: [] as number[],
    inSpeech: false,
    speechSec: 0,
    silenceSec: 0,
    frames: [] as Float32Array[],
    preroll: [] as Float32Array[],
  });

  const setPhaseBoth = useCallback((p: LivePhase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);

  const resetVad = useCallback(() => {
    const v = vad.current;
    v.inSpeech = false;
    v.speechSec = 0;
    v.silenceSec = 0;
    v.bargeSec = 0;
    v.frames = [];
    v.preroll = [];
  }, []);

  // Concatène les frames captées en un seul Float32Array.
  const collectPcm = useCallback((frames: Float32Array[]) => {
    const total = frames.reduce((n, f) => n + f.length, 0);
    const pcm = new Float32Array(total);
    let off = 0;
    for (const f of frames) {
      pcm.set(f, off);
      off += f.length;
    }
    return pcm;
  }, []);

  const resumeListening = useCallback(() => {
    if (phaseRef.current === 'idle') return;
    resetVad();
    setPhaseBoth('listening');
  }, [resetVad, setPhaseBoth]);

  // Démarre le serveur TTS une seule fois par session (mémorisé dans une
  // promesse) pour que le premier mot ne paie pas le coût du cold start.
  const ensureTtsServer = useCallback((voice: VoiceConfig) => {
    if (!ttsServerRef.current) {
      ttsServerRef.current = (async () => {
        const status = await window.grove.tts.getStatus();
        if (!status.running) {
          const deps = await window.grove.tts.ensureDeps();
          if (!deps.ok) throw new Error(deps.error ?? 'deps TTS');
          const started = await window.grove.tts.startServer({ model: voice.model });
          if (!started.ok) throw new Error(started.error ?? 'serveur TTS');
        }
      })().catch((e) => {
        ttsServerRef.current = null; // permettre une nouvelle tentative
        throw e;
      });
    }
    return ttsServerRef.current;
  }, []);

  // Synthétise UNE phrase en BLOC COMPLET (endpoint /synthesize, pas de
  // chunk-streaming). Tout l'audio est en mémoire avant la lecture → aucun
  // underrun possible, même avec un modèle plus lent que le temps réel comme
  // Voxtral (≈1.7× sur M1 Pro). Le chunk-streaming, lui, s'affamait et rendait
  // la phrase hachée (sauts/silences). Renvoie le WAV, ou null si la synthèse
  // échoue (la phrase est alors sautée sans casser la file).
  const synthSentence = useCallback(
    (sentence: string, voice: VoiceConfig): Promise<ArrayBuffer | null> =>
      window.grove.tts
        .synthesize({
          text: sentence,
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
          maxPauseMs: voice.maxPauseMs,
        })
        .then(
          (buf) => buf,
          () => null
        ),
    []
  );

  // Joue un WAV complet d'un seul tenant. Résolu à la fin de la lecture. Comme
  // l'audio est entièrement bufferisé, la lecture est continue (zéro coupure
  // au sein de la phrase).
  const playBuffer = useCallback(
    (wav: ArrayBuffer) =>
      new Promise<void>((resolve) => {
        const ctx = new AudioContext();
        const done = () => {
          cancelTtsRef.current = null;
          try {
            void ctx.close();
          } catch {
            /* noop */
          }
          resolve();
        };
        ctx.decodeAudioData(wav).then((decoded) => {
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.connect(ctx.destination);
          src.onended = done;
          src.start(0);
          cancelTtsRef.current = () => {
            try {
              src.stop();
            } catch {
              /* noop */
            }
            done();
          };
        }, done);
      }),
    []
  );

  // Worker : vide la file de phrases en les lisant dans l'ordre. Un seul à la
  // fois (ttsPlayingRef). Reprend l'écoute quand le LLM a fini ET la file est
  // vide.
  const pumpTts = useCallback(async () => {
    if (ttsPlayingRef.current) return;
    const voice = voiceRef.current;
    if (!voice) return;
    ttsPlayingRef.current = true;
    try {
      await ensureTtsServer(voice);
      // Pré-synthèse d'une phrase d'avance : pendant que la phrase courante est
      // lue, la suivante se génère déjà. Le modèle restant plus lent que le
      // temps réel, un léger silence peut subsister entre phrases (sur les fins
      // de phrase, ressenti comme une respiration) — c'est le compromis assumé.
      let prefetch: Promise<ArrayBuffer | null> | null = null;
      let prefetchText: string | null = null;
      while (ttsQueueRef.current.length > 0 && phaseRef.current === 'speaking') {
        const sentence = ttsQueueRef.current.shift()!;
        const wavPromise =
          prefetch && prefetchText === sentence ? prefetch : synthSentence(sentence, voice);
        prefetch = null;
        prefetchText = null;
        const wav = await wavPromise;
        if (phaseRef.current !== 'speaking') break;
        if (!wav) continue; // synthèse ratée → phrase sautée
        // Lance la synthèse de la phrase suivante pendant la lecture de celle-ci.
        if (ttsQueueRef.current.length > 0) {
          prefetchText = ttsQueueRef.current[0];
          prefetch = synthSentence(prefetchText, voice);
        }
        await playBuffer(wav);
      }
    } catch (e) {
      setError(`Lecture : ${e instanceof Error ? e.message : e}`);
    } finally {
      ttsPlayingRef.current = false;
      if (phaseRef.current === 'speaking') {
        if (ttsQueueRef.current.length > 0) {
          pumpRef.current();
        } else if (ttsEndedRef.current) {
          resumeListening();
        }
      }
    }
  }, [ensureTtsServer, synthSentence, playBuffer, resumeListening]);
  pumpRef.current = pumpTts;

  // Ouvre une session de lecture streaming pour la réponse qui arrive.
  const speakStreamStart = useCallback(
    (voice: VoiceConfig | null | undefined) => {
      if (phaseRef.current === 'idle') return;
      ttsBufRef.current = '';
      ttsQueueRef.current = [];
      ttsEndedRef.current = false;
      if (!voice) {
        setError('Aucune voix configurée pour cet agent — réponse non lue.');
        resumeListening();
        return;
      }
      voiceRef.current = voice;
      setPhaseBoth('speaking');
      void ensureTtsServer(voice).catch(() => {});
    },
    [ensureTtsServer, resumeListening, setPhaseBoth]
  );

  // Reçoit un delta de texte du stream LLM, en extrait les phrases complètes et
  // les met en file pour lecture immédiate.
  const speakStreamPush = useCallback((delta: string) => {
    if (phaseRef.current !== 'speaking' || !delta) return;
    ttsBufRef.current += delta;
    const { sentences, rest } = extractSentences(ttsBufRef.current);
    ttsBufRef.current = rest;
    if (sentences.length > 0) {
      ttsQueueRef.current.push(...sentences);
      pumpRef.current();
    }
  }, []);

  // Le LLM a fini : on lit le reliquat et on reprend l'écoute une fois la file
  // vidée.
  const speakStreamFinish = useCallback(() => {
    if (phaseRef.current !== 'speaking') return;
    const rest = ttsBufRef.current.trim();
    ttsBufRef.current = '';
    if (rest) ttsQueueRef.current.push(rest);
    ttsEndedRef.current = true;
    if (!ttsPlayingRef.current) {
      if (ttsQueueRef.current.length > 0) pumpRef.current();
      else resumeListening();
    }
  }, [resumeListening]);

  // Transcrit la prise courante puis remet la main à l'appelant via onUtterance.
  // En mode Omni natif, la prise audio est envoyée directement au modèle multimodal.
  const handleEndpoint = useCallback(
    async (pcm: Float32Array) => {
      if (isOmniRef.current && onOmniAudioRef.current) {
        setPhaseBoth('thinking');
        try {
          const wav = await onOmniAudioRef.current(pcm, sampleRateRef.current);
          if (wav && wav.byteLength > 0 && phaseRef.current !== 'idle') {
            setPhaseBoth('speaking');
            await playBuffer(wav);
          }
        } catch (e) {
          setError(`Omni : ${e instanceof Error ? e.message : e}`);
        } finally {
          resumeListening();
        }
        return;
      }

      setPhaseBoth('transcribing');
      try {
        const status = await window.grove.stt.getStatus();
        if (!status.running) {
          await window.grove.stt.ensureDeps();
          await window.grove.stt.startServer();
        }
        const r = await window.grove.stt.transcribe(pcm, sampleRateRef.current, {
          language: langRef.current,
        });
        const text = (r.text ?? '').trim();
        if (!text) {
          resumeListening();
          return;
        }
        setPhaseBoth('thinking');
        onUtteranceRef.current?.(text);
      } catch (e) {
        setError(`Transcription : ${e instanceof Error ? e.message : e}`);
        resumeListening();
      }
    },
    [playBuffer, resumeListening, setPhaseBoth]
  );

  // ── Callback audio temps réel : calibrage puis VAD énergie ────────────────
  const onAudio = useCallback(
    (e: AudioProcessingEvent) => {
      const buf = e.inputBuffer.getChannelData(0);
      const sr = sampleRateRef.current;
      const frameSec = buf.length / sr;
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const v = vad.current;

      if (phaseRef.current === 'calibrating') {
        v.calib.push(rms);
        if (v.calib.length >= 8) {
          const sorted = [...v.calib].sort((a, b) => a - b);
          const noise = sorted[Math.floor(sorted.length / 2)] || 0.005;
          v.startThr = Math.max(0.015, noise * 3.5);
          v.stopThr = Math.max(0.008, noise * 2.0);
          v.echoRms = v.startThr;
          v.calib = [];
          resetVad();
          setPhaseBoth('listening');
        }
        return;
      }

      // Barge-in automatique uniquement pendant 'thinking' (haut-parleurs
      // silencieux, zéro écho). Pendant 'speaking', sans AEC matériel, le retour
      // des haut-parleurs déclencherait une auto-interruption : on passe par le
      // bouton « Couper » / Échap.
      if (phaseRef.current === 'thinking') {
        v.preroll.push(new Float32Array(buf));
        const prerollMax = Math.ceil(0.3 / frameSec);
        if (v.preroll.length > prerollMax) v.preroll.shift();

        v.bargeSec = rms > v.startThr * 1.4 ? v.bargeSec + frameSec : 0;
        if (v.bargeSec >= 0.25) {
          const captured = [...v.preroll];
          ttsBufRef.current = '';
          ttsQueueRef.current = [];
          ttsEndedRef.current = true;
          try {
            cancelTtsRef.current?.();
          } catch {
            /* noop */
          }
          cancelTtsRef.current = null;
          onInterruptRef.current?.();
          resetVad();
          setPhaseBoth('listening');
          v.inSpeech = true;
          v.frames = captured;
          v.speechSec = captured.length * frameSec;
          v.silenceSec = 0;
        }
        return;
      }

      if (phaseRef.current !== 'listening') return;

      if (!v.inSpeech) {
        v.preroll.push(new Float32Array(buf));
        const prerollMax = Math.ceil(0.3 / frameSec);
        if (v.preroll.length > prerollMax) v.preroll.shift();
        if (rms > v.startThr) {
          v.inSpeech = true;
          v.frames = [...v.preroll];
          v.speechSec = 0;
          v.silenceSec = 0;
        }
      } else {
        v.frames.push(new Float32Array(buf));
        v.speechSec += frameSec;
        v.silenceSec = rms < v.stopThr ? v.silenceSec + frameSec : 0;
        const ended = v.silenceSec >= 0.8 && v.speechSec > 0.3;
        if (ended || v.speechSec >= 15) {
          const pcm = collectPcm(v.frames);
          resetVad();
          void handleEndpoint(pcm);
        }
      }
    },
    [collectPcm, handleEndpoint, resetVad, setPhaseBoth]
  );

  const cleanup = useCallback(() => {
    cancelTtsRef.current?.();
    cancelTtsRef.current = null;
    ttsQueueRef.current = [];
    ttsBufRef.current = '';
    ttsEndedRef.current = false;
    ttsPlayingRef.current = false;
    ttsServerRef.current = null;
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

  const start = useCallback(
    async (onUtterance: (text: string) => void, warmVoice?: VoiceConfig | null) => {
      setError(null);
      onUtteranceRef.current = onUtterance;
      try {
        // NB: pas d'echoCancellation/voiceProcessing. Sur macOS ça enclenche
        // l'unité « voice processing » de CoreAudio qui redirige et baisse la
        // sortie audio → on n'entendrait plus l'agent. Inutile ici puisqu'on ne
        // fait pas de barge-in (le micro n'écoute jamais pendant que l'agent
        // parle). À réintroduire avec le barge-in si on l'ajoute un jour.
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const ctx = new AudioContext();
        ctxRef.current = ctx;
        sampleRateRef.current = ctx.sampleRate;
        const source = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = onAudio;
        source.connect(proc);
        proc.connect(ctx.destination);
        procRef.current = proc;
        vad.current.calib = [];
        resetVad();
        setPhaseBoth('calibrating');
        // Démarre les serveurs en tâche de fond pour réduire la latence du premier tour.
        // Si Omni est actif, on préchauffe uniquement le serveur Omni.
        if (isOmniRef.current) {
          void window.grove.omni.getStatus().then((s) => {
            if (!s.running) void window.grove.omni.startServer();
          });
        } else {
          void window.grove.stt.getStatus().then((s) => {
            if (!s.running) window.grove.stt.ensureDeps().then(() => window.grove.stt.startServer());
          });
          if (warmVoice) void ensureTtsServer(warmVoice).catch(() => {});
        }
      } catch (e) {
        setError(`Micro inaccessible : ${e instanceof Error ? e.message : e}`);
        setPhaseBoth('idle');
        cleanup();
      }
    },
    [cleanup, ensureTtsServer, onAudio, resetVad, setPhaseBoth]
  );

  const stop = useCallback(() => {
    ttsBufRef.current = '';
    ttsQueueRef.current = [];
    ttsEndedRef.current = true;
    try {
      cancelTtsRef.current?.();
    } catch {
      /* noop */
    }
    cancelTtsRef.current = null;
    setPhaseBoth('idle');
    cleanup();
  }, [cleanup, setPhaseBoth]);

  /** Coupe immédiatement la parole de l'agent et repasse en écoute (barge-in). */
  const interrupt = useCallback(() => {
    if (phaseRef.current === 'idle') return;
    ttsBufRef.current = '';
    ttsQueueRef.current = [];
    ttsEndedRef.current = true;
    try {
      cancelTtsRef.current?.();
    } catch {
      /* noop */
    }
    cancelTtsRef.current = null;
    resumeListening();
  }, [resumeListening]);

  /** Lit la réponse de l'agent avec sa voix, puis reprend l'écoute. */
  const speakReply = useCallback(
    async (text: string, voice: VoiceConfig | null | undefined) => {
      if (phaseRef.current === 'idle') return;
      const clean = text.trim();
      if (!clean) {
        resumeListening();
        return;
      }
      if (!voice) {
        setError("Aucune voix configurée pour cet agent — réponse non lue.");
        resumeListening();
        return;
      }
      setPhaseBoth('speaking');
      try {
        const status = await window.grove.tts.getStatus();
        if (!status.running) {
          const deps = await window.grove.tts.ensureDeps();
          if (!deps.ok) throw new Error(deps.error ?? 'deps TTS');
          const started = await window.grove.tts.startServer({ model: voice.model });
          if (!started.ok) throw new Error(started.error ?? 'serveur TTS');
        }
        await new Promise<void>((resolve) => {
          const cancel = window.grove.tts.synthesizeStream(
            {
              text: clean,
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
              maxPauseMs: voice.maxPauseMs,
            },
            {
              onEnd: () => {
                cancelTtsRef.current = null;
                resolve();
              },
              onError: () => {
                cancelTtsRef.current = null;
                resolve();
              },
            }
          );
          cancelTtsRef.current = cancel;
        });
      } catch (e) {
        setError(`Lecture : ${e instanceof Error ? e.message : e}`);
      } finally {
        resumeListening();
      }
    },
    [resumeListening, setPhaseBoth]
  );

  return {
    phase,
    active: phase !== 'idle',
    error,
    start,
    stop,
    interrupt,
    speakReply,
    speakStreamStart,
    speakStreamPush,
    speakStreamFinish,
    playBuffer,
    resume: resumeListening,
  };
}
