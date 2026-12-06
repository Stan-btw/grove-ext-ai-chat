import React, { type ReactNode, useEffect, useRef } from 'react';
import { FileText, LoaderCircle } from 'lucide-react';
import { MarkdownRenderer } from '../../ui/MarkdownRenderer';
import type { MessageActivityStep, MessageItem } from '../types';
import { MessageActivityFeed } from './MessageActivityFeed';

function extractDisplayState(message: MessageItem): {
  steps: MessageActivityStep[];
  cleanContent: string;
} {
  const baseSteps = message.steps ? [...message.steps] : [];
  let content = message.content || '';

  const openIdx = content.indexOf('<think>');
  if (openIdx !== -1) {
    const closeIdx = content.indexOf('</think>');
    const thinking =
      closeIdx === -1 ? content.slice(openIdx + 7) : content.slice(openIdx + 7, closeIdx);
    const open = closeIdx === -1;
    content =
      closeIdx === -1
        ? content.slice(0, openIdx)
        : content.slice(0, openIdx) + content.slice(closeIdx + 8);

    if (!baseSteps.some((s) => s.kind === 'thought') && thinking.trim()) {
      baseSteps.unshift({
        id: `${message.id}-inline-thought`,
        kind: 'thought',
        thinking,
        done: !open && !message.streaming,
        startTime: message.createdAt,
      });
    }
  }

  return { steps: baseSteps, cleanContent: content };
}

function friendlyError(error: string): string {
  if (error.includes('mmproj') || error.includes('image input is not supported')) {
    return 'This model cannot read images. Add an mmproj file in Settings → AI to enable vision.';
  }
  return error;
}

interface MessageThreadProps {
  messages: MessageItem[];
  isStreaming: boolean;
  toolActivity: string | null;
  composer: ReactNode;
}

export function MessageThread({
  messages,
  isStreaming,
  toolActivity,
  composer,
}: MessageThreadProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const followOutputRef = useRef(true);
  const wasStreamingRef = useRef(isStreaming);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const justStarted = isStreaming && !wasStreamingRef.current;
    wasStreamingRef.current = isStreaming;
    if (!followOutputRef.current && !justStarted) return;
    el.scrollTo({ top: el.scrollHeight, behavior: isStreaming ? 'auto' : 'smooth' });
    if (justStarted) followOutputRef.current = true;
  }, [messages, toolActivity, isStreaming]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={(event) => {
          const el = event.currentTarget;
          followOutputRef.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-2"
      >
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 pb-3">
          {messages.map((message) => {
            if (message.role === 'user') {
              return (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl border border-border bg-muted/75 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-foreground">
                    {message.content ? (
                      <div className="whitespace-pre-wrap break-words">{message.content}</div>
                    ) : null}

                    {message.images && message.images.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {message.images.map((src, i) => (
                          <img
                            key={`${message.id}-img-${i}`}
                            src={src}
                            alt=""
                            className="max-h-44 rounded-lg border border-border object-cover"
                          />
                        ))}
                      </div>
                    )}

                    {message.documents && message.documents.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {message.documents.map((doc, i) => (
                          <span
                            key={`${message.id}-doc-${i}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-0.5 text-xs text-muted-foreground"
                          >
                            <FileText size={12} strokeWidth={1.8} />
                            {doc.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            const { steps, cleanContent } = extractDisplayState(message);
            const hasContent = Boolean(cleanContent.trim());

            return (
              <div key={message.id} className="flex justify-start">
                <div className="min-w-0 max-w-full flex-1 text-[13.5px] leading-relaxed text-foreground">
                  {(message.agentName || message.agentId) && (
                    <div className="mb-1.5 flex items-center gap-2">
                      <span
                        style={
                          message.agentAvatarColor
                            ? { backgroundColor: message.agentAvatarColor }
                            : undefined
                        }
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-muted text-[11px] font-semibold text-foreground"
                      >
                        {message.agentIcon || (message.agentName ? message.agentName[0].toUpperCase() : 'A')}
                      </span>
                      <span className="text-xs font-semibold text-foreground">{message.agentName}</span>
                      {message.agentBackend && (
                        <span className="rounded border border-border bg-muted/50 px-1.5 py-px text-[10px] text-muted-foreground">
                          {message.agentBackend === 'opencode'
                            ? 'OpenCode'
                            : message.agentBackend === 'openrouter'
                              ? 'Cloud'
                              : 'Local'}
                        </span>
                      )}
                    </div>
                  )}

                  {steps.length > 0 && (
                    <MessageActivityFeed
                      steps={steps}
                      streaming={message.streaming}
                      createdAt={message.createdAt}
                      workedSeconds={message.workedSeconds}
                    />
                  )}

                  {hasContent ? (
                    <MarkdownRenderer content={cleanContent} streaming={message.streaming} />
                  ) : message.streaming && steps.length === 0 ? (
                    <span className="msg-typing" aria-label="The agent is writing">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : !message.streaming && !message.error && !message.cancelled && steps.length === 0 ? (
                    <p className="text-xs italic text-muted-foreground">
                      Aucune réponse générée par l&apos;agent.
                    </p>
                  ) : null}

                  {message.error && (
                    <p className="mt-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
                      {friendlyError(message.error)}
                    </p>
                  )}
                  {message.cancelled && (
                    <p className="mt-1 text-xs italic text-muted-foreground">Stopped</p>
                  )}
                </div>
              </div>
            );
          })}

          {toolActivity && !messages.some((m) => m.streaming && (m.steps?.length ?? 0) > 0) && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle size={12} strokeWidth={2} className="msg-tool-spinner" />
              <span>{toolActivity}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[720px] shrink-0 px-4 pb-3 pt-1">{composer}</div>
    </div>
  );
}
