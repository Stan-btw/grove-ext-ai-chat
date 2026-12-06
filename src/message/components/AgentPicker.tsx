import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { getAgentAvatarColor, getAgentAvatarForeground } from '../../lib/agentAvatar';
import type { GroveAgent } from '../types';
import { getDefaultAgentFallbackName } from '../../lib/defaultAgent';

interface AgentPickerProps {
  agent: GroveAgent | null;
  agents: GroveAgent[];
  onSelect: (agent: GroveAgent) => void;
  variant?: 'label' | 'inline';
  disabled?: boolean;
}

export function AgentPicker({
  agent,
  agents,
  onSelect,
  variant = 'label',
  disabled = false,
}: AgentPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const canSwitch = agents.length > 1;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const label = agent?.name ?? getDefaultAgentFallbackName();

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <button
        type="button"
        aria-haspopup={canSwitch ? 'menu' : undefined}
        aria-expanded={canSwitch ? open : undefined}
        disabled={disabled || !canSwitch}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-70"
      >
        {variant === 'label' && <span className="text-muted-foreground">Default :</span>}
        <span>{label}</span>
        {canSwitch && <ChevronDown size={13} strokeWidth={2} className="text-muted-foreground" />}
      </button>

      {open && canSwitch && (
        <div
          role="menu"
          aria-label="Choose an agent"
          className="absolute left-1/2 top-full z-40 mt-2 w-60 -translate-x-1/2 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl"
        >
          {agents.map((item) => {
            const active = item.id === agent?.id;
            const avatarColor = getAgentAvatarColor(item);
            return (
              <button
                key={item.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setOpen(false);
                  onSelect(item);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                  active ? 'bg-muted text-foreground' : 'hover:bg-muted/60'
                }`}
              >
                <span
                  aria-hidden
                  style={{
                    backgroundColor: avatarColor,
                    color: getAgentAvatarForeground(avatarColor),
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
                >
                  {item.icon || '•'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{item.name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.model || 'local model'}
                  </span>
                </span>
                {active && <Check size={14} strokeWidth={2.2} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
