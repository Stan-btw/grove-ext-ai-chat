import React, { type ReactNode } from 'react';
import { UserPlus, X } from 'lucide-react';
import { getAgentAvatarColor, getAgentAvatarForeground } from '../../lib/agentAvatar';
import type { GroveAgent } from '../types';
import { AgentPicker } from './AgentPicker';

interface MessageLandingProps {
  agent: GroveAgent | null;
  agents: GroveAgent[];
  participants: GroveAgent[];
  onSelectAgent: (agent: GroveAgent) => void;
  onRemoveParticipant?: (agentId: string) => void;
  onOpenParticipants?: () => void;
  userName: string;
  composer: ReactNode;
  disabled?: boolean;
  starterPrompts?: string[];
  onSelectPrompt?: (prompt: string) => void;
  agentSwitcher?: ReactNode;
  embedded?: boolean;
}

export function MessageLanding({
  agent,
  agents,
  participants,
  onSelectAgent,
  onRemoveParticipant,
  onOpenParticipants,
  userName,
  composer,
  disabled = false,
  starterPrompts,
  onSelectPrompt,
  agentSwitcher,
  embedded = false,
}: MessageLandingProps) {
  const isGroup = participants.length > 1;
  const prompts =
    starterPrompts ??
    (embedded
      ? ['Summarize this workspace', 'Find risks in my changes', 'Explain what to do next']
      : ['Start a plan', 'Debug an issue', 'Review an idea']);

  return (
    <div
      className={` flex w-full  flex-1 flex-col justify-between gap-6 px-4 ${
        embedded ? 'py-3' : 'py-6'
      }`}
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <h1
          className={`flex flex-col font-semibold tracking-tight text-foreground ${
            embedded ? 'text-lg' : 'text-2xl sm:text-[28px]'
          }`}
        >
          <span className="text-muted-foreground font-normal">Hi {userName},</span>
          <span>Let&apos;s start Messaging</span>
        </h1>

        {isGroup ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card/60 px-4 py-2.5">
            <span className="text-[11px] font-medium text-muted-foreground">
              Discussion de groupe ({participants.length} agents)
            </span>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {participants.map((p) => {
                const bg = getAgentAvatarColor(p);
                return (
                  <span
                    key={p.id}
                    title={`${p.name} (${p.model || 'modèle'})`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 py-0.5 pl-1 pr-2 text-xs text-foreground"
                  >
                    <span
                      style={{ backgroundColor: bg, color: getAgentAvatarForeground(bg) }}
                      className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-semibold"
                    >
                      {p.icon || p.name[0]}
                    </span>
                    <span>{p.name}</span>
                    {onRemoveParticipant && (
                      <button
                        type="button"
                        onClick={() => onRemoveParticipant(p.id)}
                        title={`Retirer ${p.name}`}
                        aria-label={`Retirer ${p.name}`}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X size={10} strokeWidth={2.4} />
                      </button>
                    )}
                  </span>
                );
              })}
              {onOpenParticipants && (
                <button
                  type="button"
                  onClick={onOpenParticipants}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <UserPlus size={11} /> Gérer
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            {agentSwitcher || (
              <AgentPicker agent={agent} agents={agents} onSelect={onSelectAgent} disabled={disabled} />
            )}
            {onOpenParticipants && !agentSwitcher && (
              <button
                type="button"
                onClick={onOpenParticipants}
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <UserPlus size={12} strokeWidth={1.8} />
                <span>Inviter un autre agent / Créer un groupe</span>
              </button>
            )}
          </div>
        )}

        {prompts.length > 0 && onSelectPrompt && (
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
            {prompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => onSelectPrompt(prompt)}
                className="rounded-full border border-border bg-card/60 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-foreground/25 hover:bg-muted hover:text-foreground"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="w-full shrink-0">{composer}</div>
    </div>
  );
}
