import React, { useCallback, useEffect, useRef } from 'react';
import {
  AudioLines,
  Brain,
  FileText,
  ImagePlus,
  Loader2,
  Mic,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { DictationState } from '../../hooks/useDictation';
import type { LivePhase } from '../../hooks/useLiveVoice';
import type { MessageAttachment } from '../types';
import { formatBytes } from '../utils';

export interface MessageComposerToolbarProps {
  attachments: MessageAttachment[];
  onAddAttachments: (files: FileList, kind: MessageAttachment['kind']) => void | Promise<void>;
  onRemoveAttachment: (id: string) => void;
  isStreaming?: boolean;
  thinkingMode?: boolean;
  onToggleThinking?: () => void;
  dictationState?: DictationState;
  dictationError?: string | null;
  onToggleDictation?: () => void;
  liveActive?: boolean;
  livePhase?: LivePhase;
  liveError?: string | null;
  onToggleLive?: () => void;
  onInterruptLive?: () => void;
  autoSpeakEnabled?: boolean;
  isAutoSpeaking?: boolean;
  onToggleAutoSpeak?: () => void;
}

function liveTitle(active: boolean, phase: LivePhase, error: string | null | undefined) {
  if (!active) return 'Hands-free voice conversation';
  if (error) return error;
  const labels: Partial<Record<LivePhase, string>> = {
    speaking: 'Live mode — agent is speaking (click to stop)',
    listening: 'Live mode — listening (click to stop)',
    calibrating: 'Live mode — calibrating microphone…',
    transcribing: 'Live mode — transcribing…',
    thinking: 'Live mode — thinking…',
  };
  return labels[phase] ?? 'Live mode — click to stop';
}

const PILL_IDLE =
  'border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground';
const PILL_ACTIVE = 'border-foreground/30 bg-primary text-primary-foreground';

export function MessageComposerToolbar({
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  isStreaming = false,
  thinkingMode = false,
  onToggleThinking,
  dictationState = 'idle',
  dictationError = null,
  onToggleDictation,
  liveActive = false,
  livePhase = 'idle',
  liveError = null,
  onToggleLive,
  onInterruptLive,
  autoSpeakEnabled = false,
  isAutoSpeaking = false,
  onToggleAutoSpeak,
}: MessageComposerToolbarProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const dictating = dictationState !== 'idle';
  const canInterruptLive =
    liveActive && (livePhase === 'speaking' || livePhase === 'thinking') && !!onInterruptLive;

  useEffect(() => {
    if (!canInterruptLive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onInterruptLive();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canInterruptLive, onInterruptLive]);

  const handleFiles = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>, kind: MessageAttachment['kind']) => {
      const files = event.currentTarget.files;
      if (files && files.length > 0) void onAddAttachments(files, kind);
      event.currentTarget.value = '';
    },
    [onAddAttachments]
  );

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title="Attach an image"
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors ${PILL_IDLE}`}
          >
            <ImagePlus size={13} strokeWidth={1.8} />
            <span className="hidden sm:inline">image</span>
          </button>
          <button
            type="button"
            onClick={() => documentInputRef.current?.click()}
            title="Attach a document"
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors ${PILL_IDLE}`}
          >
            <FileText size={13} strokeWidth={1.8} />
            <span className="hidden sm:inline">document</span>
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => handleFiles(e, 'image')}
          />
          <input
            ref={documentInputRef}
            type="file"
            accept=".txt,.md,.markdown,.json,.csv,.log,.yaml,.yml,.ts,.tsx,.js,.jsx,.py,.css,.html,.xml,.toml"
            multiple
            hidden
            onChange={(e) => handleFiles(e, 'document')}
          />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {onToggleThinking && (
            <button
              type="button"
              onClick={onToggleThinking}
              aria-pressed={thinkingMode}
              title={thinkingMode ? 'Thinking mode on — switch to direct' : 'Direct mode — switch to thinking'}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                thinkingMode ? PILL_ACTIVE : PILL_IDLE
              }`}
            >
              <Brain size={12} strokeWidth={1.9} />
              <span>{thinkingMode ? 'thinking' : 'direct'}</span>
            </button>
          )}

          {onToggleDictation && (
            <button
              type="button"
              onClick={onToggleDictation}
              disabled={isStreaming || dictationState === 'transcribing' || liveActive}
              aria-pressed={dictating}
              title={
                dictationState === 'recording'
                  ? 'Stop and transcribe'
                  : dictationState === 'transcribing'
                    ? 'Transcribing…'
                    : dictationError || 'Dictate'
              }
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors disabled:opacity-40 ${
                dictationState === 'recording'
                  ? 'border-destructive/40 bg-destructive/15 text-destructive'
                  : PILL_IDLE
              }`}
            >
              {dictationState === 'transcribing' ? (
                <Loader2 size={13} className="msg-tool-spinner" />
              ) : (
                <Mic size={13} className={dictationState === 'recording' ? 'animate-pulse' : ''} />
              )}
            </button>
          )}

          {onToggleLive && (
            <button
              type="button"
              onClick={onToggleLive}
              disabled={dictating}
              aria-pressed={liveActive}
              title={liveTitle(liveActive, livePhase, liveError)}
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors disabled:opacity-40 ${
                liveActive ? PILL_ACTIVE : PILL_IDLE
              }`}
            >
              {livePhase === 'transcribing' || livePhase === 'thinking' ? (
                <Loader2 size={13} className="msg-tool-spinner" />
              ) : (
                <AudioLines size={13} className={liveActive ? 'animate-pulse' : ''} />
              )}
            </button>
          )}

          {canInterruptLive && (
            <button
              type="button"
              onClick={onInterruptLive}
              title="Couper l'agent et parler maintenant (Échap)"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              <Mic size={11} />
              <span>Couper</span>
            </button>
          )}

          {onToggleAutoSpeak && (
            <button
              type="button"
              onClick={onToggleAutoSpeak}
              aria-label="Toggle read aloud"
              aria-pressed={autoSpeakEnabled}
              title={
                isAutoSpeaking
                  ? 'Stop reading aloud'
                  : autoSpeakEnabled
                    ? 'Read replies aloud — click to disable'
                    : 'Read replies aloud — click to enable'
              }
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                isAutoSpeaking || autoSpeakEnabled ? PILL_ACTIVE : PILL_IDLE
              }`}
            >
              {autoSpeakEnabled ? (
                <Volume2 size={13} className={isAutoSpeaking ? 'animate-pulse' : ''} />
              ) : (
                <VolumeX size={13} />
              )}
            </button>
          )}
        </div>
      </div>

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Attachments">
          {attachments.map((att) => (
            <span
              key={att.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/60 py-1 pl-1.5 pr-2 text-xs text-foreground"
            >
              {att.kind === 'image' ? (
                <img src={att.value} alt={att.name} className="h-5 w-5 rounded object-cover" />
              ) : (
                <FileText size={13} className="text-muted-foreground" />
              )}
              <span className="max-w-[140px] truncate">{att.name}</span>
              {att.size ? (
                <span className="text-[10px] text-muted-foreground">{formatBytes(att.size)}</span>
              ) : null}
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={`Remove ${att.name}`}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
