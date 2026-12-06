import React from 'react';
import { Terminal } from 'lucide-react';
import type { MessageCommand } from '../commands';
import { MessageDialog } from './MessageDialog';

interface MessageCommandsDialogProps {
  open: boolean;
  commands: MessageCommand[];
  onRun: (command: string) => void;
  onClose: () => void;
}

export function MessageCommandsDialog({
  open,
  commands,
  onRun,
  onClose,
}: MessageCommandsDialogProps) {
  return (
    <MessageDialog
      open={open}
      onClose={onClose}
      title="Commands"
      icon={<Terminal size={15} strokeWidth={1.9} aria-hidden />}
      badge={
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {commands.length}
        </span>
      }
      footer={
        <>
          <span>
            Type <kbd>/</kbd> in the composer to filter commands
          </span>
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> then <kbd>Enter</kbd>
          </span>
        </>
      }
    >
      <div className="flex flex-col gap-0.5">
        {commands.map((command) => (
          <button
            key={command.name}
            type="button"
            onClick={() => onRun(command.name)}
            className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-muted/70 focus-visible:bg-muted/70 focus-visible:outline-none"
          >
            <span className="flex items-center gap-2 font-mono text-xs font-medium text-foreground">
              <span>{command.usage ?? command.name}</span>
              {command.aliases?.length ? (
                <span className="text-[11px] font-normal text-muted-foreground">
                  {command.aliases.join(' · ')}
                </span>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{command.description}</span>
          </button>
        ))}
      </div>
    </MessageDialog>
  );
}
