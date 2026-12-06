import React, { useEffect, useMemo, useState } from 'react';
import { History, MessageSquare } from 'lucide-react';
import type { ChatSessionMeta } from '../../ui/aiChatSessions';
import { listMessageSessions } from '../sessions';
import { MessageDialog } from './MessageDialog';

interface MessageSessionsDialogProps {
  open: boolean;
  activeSessionKey: string;
  onClose: () => void;
  onSelect: (sessionKey: string) => void;
}

function formatSessionDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function sessionLabel(session: ChatSessionMeta): string {
  return session.title?.trim() || 'Untitled conversation';
}

export function MessageSessionsDialog({
  open,
  activeSessionKey,
  onClose,
  onSelect,
}: MessageSessionsDialogProps) {
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setSessions(listMessageSessions());
    setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return sessions;
    return sessions.filter(
      (s) =>
        sessionLabel(s).toLowerCase().includes(needle) ||
        s.agentName?.toLowerCase().includes(needle) ||
        s.preview?.toLowerCase().includes(needle)
    );
  }, [query, sessions]);

  return (
    <MessageDialog
      open={open}
      onClose={onClose}
      title="Conversations"
      ariaLabel="Conversation history"
      icon={<History size={15} strokeWidth={1.9} aria-hidden />}
      badge={
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {sessions.length}
        </span>
      }
      search={{ value: query, onChange: setQuery, placeholder: 'Search conversations…' }}
      footer={
        <>
          <span>
            <kbd>/new</kbd> new
          </span>
          <span>
            <kbd>/sessions</kbd> history
          </span>
          <span>
            <kbd>/help</kbd> commands
          </span>
        </>
      }
    >
      {filtered.length === 0 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          {sessions.length === 0
            ? 'No conversations yet. Type /new to start one.'
            : 'No conversation matches your search.'}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {filtered.map((session) => {
            const isActive = session.sessionKey === activeSessionKey;
            return (
              <button
                key={session.sessionKey}
                type="button"
                onClick={() => onSelect(session.sessionKey)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                  isActive ? 'bg-muted text-foreground' : 'hover:bg-muted/60 text-foreground/90'
                }`}
              >
                <MessageSquare size={14} strokeWidth={1.8} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-xs font-medium">
                    <span className="truncate">{sessionLabel(session)}</span>
                    {isActive && (
                      <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                        active
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {session.agentName ? `${session.agentName} · ` : ''}
                    {session.messageCount} message{session.messageCount > 1 ? 's' : ''}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {formatSessionDate(session.savedAt)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </MessageDialog>
  );
}
