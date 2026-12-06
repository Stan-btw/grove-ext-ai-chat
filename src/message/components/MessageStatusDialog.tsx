import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cloud,
  Cpu,
  Loader2,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import type { GroveAgent } from '../types';
import {
  backendName,
  modelLabel,
  readMessageRuntimeStatus,
  type MessageRuntimeStatus,
} from '../status';
import { MessageDialog } from './MessageDialog';

interface MessageStatusDialogProps {
  open: boolean;
  agent: GroveAgent | null;
  onClose: () => void;
}

function healthBadge(status: MessageRuntimeStatus) {
  switch (status.health) {
    case 'ok':
      return {
        tone: 'border-border bg-muted text-foreground',
        icon: <CheckCircle2 size={12} strokeWidth={2.1} aria-hidden />,
        label: typeof status.latencyMs === 'number' ? `Responding · ${status.latencyMs} ms` : 'Responding',
      };
    case 'remote':
      return {
        tone: 'border-border bg-muted/60 text-muted-foreground',
        icon: <Cloud size={12} strokeWidth={2.1} aria-hidden />,
        label: 'Cloud backend',
      };
    case 'unreachable':
      return {
        tone: 'border-destructive/30 bg-destructive/10 text-destructive',
        icon: <XCircle size={12} strokeWidth={2.1} aria-hidden />,
        label: status.running ? 'Not responding' : 'Stopped',
      };
    default:
      return {
        tone: 'border-border bg-muted/40 text-muted-foreground',
        icon: <Activity size={12} strokeWidth={2.1} aria-hidden />,
        label: 'Unknown',
      };
  }
}

export function MessageStatusDialog({ open, agent, onClose }: MessageStatusDialogProps) {
  const [status, setStatus] = useState<MessageRuntimeStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      setError(null);
      try {
        const next = await readMessageRuntimeStatus(agent);
        if (!isCancelled?.()) setStatus(next);
      } catch (cause) {
        if (!isCancelled?.()) {
          setError(cause instanceof Error && cause.message ? cause.message : 'Could not read status.');
        }
      } finally {
        if (!isCancelled?.()) setLoading(false);
      }
    },
    [agent]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void refresh(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [open, refresh]);

  const badge = status ? healthBadge(status) : null;
  const rows: Array<[React.ReactNode, React.ReactNode]> = status
    ? [
        ['Health', badge?.label],
        ['Agent', status.agentName],
        ['Model', modelLabel(status.model)],
        ['Backend', backendName(status.backend)],
        [
          'Server',
          status.health === 'remote' ? (
            'Remote provider'
          ) : status.running ? (
            <span className="inline-flex items-center gap-1">
              <Server size={12} strokeWidth={1.9} />
              Running{status.pid ? ` · pid ${status.pid}` : ''}
            </span>
          ) : (
            'Stopped'
          ),
        ],
        ['Address', status.health === 'remote' ? 'remote' : status.port ? `127.0.0.1:${status.port}` : '—'],
        ['Vision', status.mmproj ? modelLabel(status.mmproj) : 'text only'],
        ['Session', status.sessionKey.startsWith('agent:') ? 'per-agent model' : 'chat role'],
        [
          <span key="checked" className="inline-flex items-center gap-1">
            <Cpu size={11} strokeWidth={1.9} /> Checked
          </span>,
          new Date(status.checkedAt).toLocaleTimeString(undefined, {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        ],
      ]
    : [];

  return (
    <MessageDialog
      open={open}
      onClose={onClose}
      title="Model status"
      icon={<Activity size={15} strokeWidth={1.9} aria-hidden />}
      badge={
        badge && (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.tone}`}>
            {loading ? <Loader2 size={12} className="msg-tool-spinner" /> : badge.icon}
            {loading ? 'Checking…' : badge.label}
          </span>
        )
      }
      headerActions={
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          aria-label="Refresh status"
          title="Check again"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw size={14} strokeWidth={2} className={loading ? 'msg-tool-spinner' : undefined} />
        </button>
      }
      footer={
        <>
          <span>
            <kbd>/status</kbd> checks again
          </span>
          <span>
            <kbd>/model</kbd> active model
          </span>
        </>
      }
    >
      {error ? (
        <p className="py-6 text-center text-xs text-destructive">{error}</p>
      ) : !status ? (
        <p className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
          <Loader2 size={14} className="msg-tool-spinner" /> Checking the model server…
        </p>
      ) : (
        <div className="divide-y divide-border/60 px-2">
          {rows.map(([label, value], idx) => (
            <div key={idx} className="flex items-center justify-between gap-3 py-2 text-xs">
              <span className="text-muted-foreground">{label}</span>
              <span className="truncate font-medium text-foreground">{value}</span>
            </div>
          ))}
          {status.detail && (
            <p className="pt-2.5 text-[11px] leading-relaxed text-muted-foreground">{status.detail}</p>
          )}
        </div>
      )}
    </MessageDialog>
  );
}
