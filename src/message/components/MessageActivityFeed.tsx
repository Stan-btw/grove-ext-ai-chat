import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, LoaderCircle } from 'lucide-react';
import {
  formatToolAction,
  formatWorkedDuration,
  summarizeToolGroupHeadline,
  type ActivityToolItem,
} from '../model/activityFormat';
import type { MessageActivityStep } from '../types';

function FileBadge({ filename }: { filename: string }) {
  const ext = filename.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';
  return (
    <span className="inline-flex shrink-0 items-center rounded border border-border bg-muted px-1 py-px font-mono text-[9px] font-semibold tracking-tight text-muted-foreground">
      {ext}
    </span>
  );
}

function ThoughtStepRow({ step }: { step: Extract<MessageActivityStep, { kind: 'thought' }> }) {
  const [expanded, setExpanded] = useState(false);
  const [liveSeconds, setLiveSeconds] = useState(() =>
    Math.max(1, Math.round((Date.now() - step.startTime) / 1000))
  );

  useEffect(() => {
    if (step.done) return;
    const timer = window.setInterval(() => {
      setLiveSeconds(Math.max(1, Math.round((Date.now() - step.startTime) / 1000)));
    }, 500);
    return () => window.clearInterval(timer);
  }, [step.done, step.startTime]);

  const duration =
    step.durationSeconds ??
    (step.done
      ? step.endTime
        ? Math.max(1, Math.round((step.endTime - step.startTime) / 1000))
        : Math.max(1, Math.round(step.thinking.trim().split(/\s+/).filter(Boolean).length / 28))
      : liveSeconds);

  const hasText = Boolean(step.thinking.trim());

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => hasText && setExpanded((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-md py-0.5 text-left text-xs text-muted-foreground transition-colors ${
          hasText ? 'cursor-pointer hover:text-foreground' : 'cursor-default'
        }`}
      >
        {!step.done && <LoaderCircle size={12} strokeWidth={2} className="msg-tool-spinner shrink-0" />}
        <span>{step.done ? `Thought for ${duration}s` : `Thinking (${duration}s)…`}</span>
        {hasText && (expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
      </button>

      {expanded && hasText && (
        <div className="my-1 ml-2 border-l border-border pl-3 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {step.thinking.trim()}
        </div>
      )}
    </div>
  );
}

function ToolStepRow({ step }: { step: Extract<MessageActivityStep, { kind: 'tool' }> }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const action = useMemo(() => {
    const item: ActivityToolItem = {
      id: step.id,
      type: 'tool-use',
      name: step.name,
      args: step.args ?? {},
      result: step.result,
      done: step.done,
      startTime: step.startTime,
      endTime: step.endTime,
    };
    return formatToolAction(item);
  }, [step]);

  const hasArgs =
    step.args != null &&
    (typeof step.args !== 'object' || Object.keys(step.args as Record<string, unknown>).length > 0);
  const hasDetails = hasArgs || Boolean(step.result);
  const isErrorResult =
    typeof step.result === 'string' &&
    /^(Error|Command error|Failed to|Tool ".*" is not enabled|Unknown tool)/i.test(step.result.trim());

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const payload = step.result ?? JSON.stringify(step.args ?? {}, null, 2);
    void navigator.clipboard?.writeText(payload).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => hasDetails && setExpanded((prev) => !prev)}
        className={`inline-flex min-w-0 items-center gap-1.5 rounded-md py-0.5 text-left text-xs text-muted-foreground transition-colors ${
          hasDetails ? 'cursor-pointer hover:text-foreground' : 'cursor-default'
        }`}
      >
        {!step.done && <LoaderCircle size={12} strokeWidth={2} className="msg-tool-spinner shrink-0" />}
        <span className="shrink-0 font-medium text-foreground/85">{action.verb}</span>
        {action.badge && <FileBadge filename={action.badge} />}
        {action.target && <span className="truncate font-mono text-[11px]">{action.target}</span>}
        {action.detail && <span className="truncate text-[11px] opacity-75">{action.detail}</span>}
        {step.done && isErrorResult && <span className="shrink-0 text-destructive">· Error</span>}
        {hasDetails && (
          <span className="shrink-0">
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </span>
        )}
      </button>

      {expanded && hasDetails && (
        <div className="relative my-1 ml-2 rounded-lg border border-border bg-muted/40 p-2.5 text-[11px]">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy"
            aria-label="Copy tool output"
            className="absolute right-2 top-2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </button>
          {hasArgs && (
            <div className="mb-2 last:mb-0">
              <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Arguments
              </div>
              <pre className="max-h-40 overflow-auto font-mono whitespace-pre-wrap text-foreground/90">
                {typeof step.args === 'string' ? step.args : JSON.stringify(step.args, null, 2)}
              </pre>
            </div>
          )}
          {step.result && (
            <div>
              <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Result
              </div>
              <pre className="max-h-48 overflow-auto font-mono whitespace-pre-wrap text-foreground/90">
                {step.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MessageActivityFeed({
  steps,
  streaming,
  createdAt,
  workedSeconds,
}: {
  steps: MessageActivityStep[];
  streaming?: boolean;
  createdAt: number;
  workedSeconds?: number;
}) {
  const [rootExpanded, setRootExpanded] = useState(true);
  const [groupExpanded, setGroupExpanded] = useState(true);
  const [liveElapsed, setLiveElapsed] = useState(() =>
    Math.max(1, Math.round((Date.now() - createdAt) / 1000))
  );

  useEffect(() => {
    if (!streaming) return;
    const timer = window.setInterval(() => {
      setLiveElapsed(Math.max(1, Math.round((Date.now() - createdAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [streaming, createdAt]);

  const toolSteps = useMemo(
    () => steps.filter((s): s is Extract<MessageActivityStep, { kind: 'tool' }> => s.kind === 'tool'),
    [steps]
  );

  const totalSeconds = useMemo(() => {
    if (workedSeconds != null && workedSeconds > 0) return workedSeconds;
    if (streaming) return liveElapsed;
    const sum = steps.reduce((acc, s) => {
      if (s.kind === 'thought' && s.durationSeconds) return acc + s.durationSeconds;
      if (s.endTime && s.startTime) return acc + Math.max(1, Math.round((s.endTime - s.startTime) / 1000));
      return acc + 1;
    }, 0);
    return Math.max(1, sum);
  }, [workedSeconds, streaming, liveElapsed, steps]);

  if (steps.length === 0) return null;

  const groupHeadline = toolSteps.length > 0 ? summarizeToolGroupHeadline(toolSteps) : null;
  const renderedSteps = steps.map((step) =>
    step.kind === 'thought' ? (
      <ThoughtStepRow key={step.id} step={step} />
    ) : (
      <ToolStepRow key={step.id} step={step} />
    )
  );

  return (
    <div className="mb-2 flex flex-col gap-1" data-testid="message-activity-tree">
      <button
        type="button"
        onClick={() => setRootExpanded((prev) => !prev)}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        {streaming && <LoaderCircle size={12} strokeWidth={2} className="msg-tool-spinner" />}
        <span>{streaming ? `Working (${totalSeconds}s)…` : formatWorkedDuration(totalSeconds)}</span>
        {rootExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>

      {rootExpanded && (
        <div className="ml-1.5 border-l border-border/80 pl-3">
          {groupHeadline ? (
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => setGroupExpanded((prev) => !prev)}
                className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <span>{groupHeadline}</span>
                {groupExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {groupExpanded && <div className="mt-0.5 flex flex-col gap-0.5">{renderedSteps}</div>}
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">{renderedSteps}</div>
          )}
        </div>
      )}
    </div>
  );
}
