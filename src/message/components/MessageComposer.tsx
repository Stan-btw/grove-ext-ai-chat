import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import type { MessageCommand } from '../commands';
import {
  MessageComposerToolbar,
  type MessageComposerToolbarProps,
} from './MessageComposerToolbar';

export interface MessageComposerProps extends MessageComposerToolbarProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  autoFocus?: boolean;
  compact?: boolean;
  placeholder?: string;
  commands?: MessageCommand[];
}

export function MessageComposer({
  value,
  onChange,
  onSend,
  onStop,
  autoFocus = false,
  compact = false,
  placeholder = 'Write a message…',
  commands = [],
  ...toolbarProps
}: MessageComposerProps) {
  const { isStreaming = false, attachments } = toolbarProps;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const commandMenuId = useId();
  const [commandIndex, setCommandIndex] = useState(0);
  const [commandMenuDismissed, setCommandMenuDismissed] = useState(false);

  const slashQuery =
    value.startsWith('/') && !/\s/.test(value) ? value.slice(1).toLowerCase() : null;
  const commandMatches = useMemo(
    () =>
      slashQuery === null
        ? []
        : commands.filter((cmd) => cmd.name.slice(1).toLowerCase().startsWith(slashQuery)),
    [commands, slashQuery]
  );
  const commandMenuOpen = slashQuery !== null && commandMatches.length > 0 && !commandMenuDismissed;
  const activeCommandIndex = Math.min(commandIndex, Math.max(commandMatches.length - 1, 0));

  const applyCommand = useCallback(
    (command: MessageCommand) => {
      onChange(command.usage ? `${command.name} ` : command.name);
    },
    [onChange]
  );

  useEffect(() => {
    setCommandIndex(0);
    setCommandMenuDismissed(false);
  }, [value]);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [value]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (commandMenuOpen && commandMatches.length > 0) {
        const count = commandMatches.length;
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setCommandIndex((prev) => (prev + 1) % count);
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setCommandIndex((prev) => (prev - 1 + count) % count);
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setCommandMenuDismissed(true);
          return;
        }
        if (event.key === 'Tab') {
          event.preventDefault();
          applyCommand(commandMatches[activeCommandIndex]);
          return;
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          const picked = commandMatches[activeCommandIndex];
          const typed = value.trim().toLowerCase();
          const pickedIsTyped =
            picked &&
            (picked.name.toLowerCase() === typed ||
              picked.aliases?.some((alias) => alias.toLowerCase() === typed));
          if (picked && !pickedIsTyped) {
            event.preventDefault();
            applyCommand(picked);
            return;
          }
        }
      }

      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        const isCommand = value.trimStart().startsWith('/');
        if (!isStreaming || isCommand) onSend();
      }
    },
    [activeCommandIndex, applyCommand, commandMatches, commandMenuOpen, isStreaming, onSend, value]
  );

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div className={`relative flex flex-col gap-2 ${compact ? 'text-xs' : ''}`}>
      <MessageComposerToolbar {...toolbarProps} />

      {commandMenuOpen && (
        <div
          id={commandMenuId}
          role="listbox"
          aria-label="Slash commands"
          className="max-h-52 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl"
        >
          {commandMatches.map((command, index) => (
            <button
              key={command.name}
              id={`${commandMenuId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={index === activeCommandIndex}
              onMouseEnter={() => setCommandIndex(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCommand(command)}
              className={`flex w-full items-baseline justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                index === activeCommandIndex ? 'bg-muted text-foreground' : 'hover:bg-muted/60'
              }`}
            >
              <span className="shrink-0 font-mono font-medium">{command.usage ?? command.name}</span>
              <span className="truncate text-[11px] text-muted-foreground">{command.description}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2 rounded-2xl border border-border bg-card/90 px-3.5 py-2 shadow-sm transition-colors focus-within:border-foreground/30">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label="Message"
          aria-autocomplete="list"
          aria-expanded={commandMenuOpen}
          aria-controls={commandMenuOpen ? commandMenuId : undefined}
          aria-activedescendant={
            commandMenuOpen ? `${commandMenuId}-option-${activeCommandIndex}` : undefined
          }
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className="max-h-36 min-h-[24px] flex-1 resize-none bg-transparent py-0.5 text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
        />

        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            title="Stop generating"
            aria-label="Stop generating"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-destructive/15 text-destructive transition-colors hover:bg-destructive/25"
          >
            <Square size={12} strokeWidth={2.4} fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            title="Send"
            aria-label="Send message"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-30"
          >
            <ArrowUp size={16} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
  );
}
