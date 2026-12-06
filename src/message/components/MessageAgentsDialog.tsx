import React, { useEffect, useMemo, useState } from 'react';
import { Check, UserMinus, UserPlus, Users } from 'lucide-react';
import { getAgentAvatarColor, getAgentAvatarForeground } from '../../lib/agentAvatar';
import type { GroveAgent } from '../types';
import { modelLabel } from '../status';
import { MessageDialog } from './MessageDialog';

export interface MessageAgentsDialogProps {
  open: boolean;
  agents: GroveAgent[];
  participants: GroveAgent[];
  activeAgent: GroveAgent | null;
  onSelectSoleAgent: (agent: GroveAgent) => void;
  onAddParticipant: (agent: GroveAgent) => void;
  onRemoveParticipant: (agentId: string) => void;
  onClose: () => void;
}

function AgentAvatar({ agent }: { agent: GroveAgent }) {
  const bg = getAgentAvatarColor(agent);
  return (
    <span
      aria-hidden
      style={{ backgroundColor: bg, color: getAgentAvatarForeground(bg) }}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
    >
      {agent.icon || '•'}
    </span>
  );
}

export function MessageAgentsDialog({
  open,
  agents = [],
  participants = [],
  activeAgent,
  onSelectSoleAgent,
  onAddParticipant,
  onRemoveParticipant,
  onClose,
}: MessageAgentsDialogProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const participantIds = useMemo(() => new Set(participants.map((a) => a.id)), [participants]);
  const isGroup = participants.length > 1;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(needle) ||
        a.id.toLowerCase().includes(needle) ||
        a.model.toLowerCase().includes(needle)
    );
  }, [agents, query]);

  return (
    <MessageDialog
      open={open}
      onClose={onClose}
      title="Participants & Agents"
      maxWidthClass="max-w-[520px]"
      icon={<Users size={15} strokeWidth={1.9} aria-hidden />}
      badge={
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {participants.length} actif{participants.length > 1 ? 's' : ''}
        </span>
      }
      search={
        agents.length > 2
          ? { value: query, onChange: setQuery, placeholder: 'Rechercher un agent…' }
          : undefined
      }
      footer={
        <>
          <span>
            <kbd>/solo billie</kbd> tête-à-tête
          </span>
          <span>
            <kbd>/add</kbd> inviter
          </span>
          <span>
            <kbd>/remove</kbd> retirer
          </span>
        </>
      }
    >
      <div className="space-y-3 px-2 py-1">
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs leading-relaxed">
          <div className="font-semibold text-foreground">
            {isGroup
              ? `Mode Groupe (${participants.length} agents)`
              : 'Conversation directe (1-à-1)'}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {isGroup
              ? "Les agents dialoguent entre eux. Cliquez sur Solo pour revenir en tête-à-tête."
              : `Échange direct avec ${participants[0]?.name || activeAgent?.name || 'votre agent'}. Invitez d'autres agents pour former un groupe.`}
          </p>
        </div>

        <section>
          <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Dans cette conversation
          </h3>
          <div className="space-y-1">
            {participants.map((agent) => (
              <div
                key={`part-${agent.id}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <AgentAvatar agent={agent} />
                  <span className="truncate text-xs font-medium text-foreground">{agent.name}</span>
                </div>
                {isGroup ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSoleAgent(agent);
                        onClose();
                      }}
                      className="rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted/80"
                    >
                      Solo
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveParticipant(agent.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/20"
                    >
                      <UserMinus size={11} /> Retirer
                    </button>
                  </div>
                ) : (
                  <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    En tête-à-tête
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tous les agents ({filtered.length})
          </h3>
          {filtered.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {agents.length === 0
                ? 'Aucun agent configuré dans Settings → AI.'
                : 'Aucun agent ne correspond à votre recherche.'}
            </p>
          ) : (
            <div className="space-y-1">
              {filtered.map((agent) => {
                const isMember = participantIds.has(agent.id);
                return (
                  <div
                    key={agent.id}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ${
                      isMember ? 'bg-muted/50' : 'hover:bg-muted/30'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AgentAvatar agent={agent} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                          <span className="truncate">{agent.name}</span>
                          {isMember && (
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold">
                              actif
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {modelLabel(agent.model)}
                          {agent.backend ? ` · ${agent.backend}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isMember ? (
                        isGroup ? (
                          <button
                            type="button"
                            onClick={() => onRemoveParticipant(agent.id)}
                            className="rounded-md border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive hover:bg-destructive/20"
                          >
                            Retirer
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <Check size={12} strokeWidth={2.4} /> Solo
                          </span>
                        )
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onAddParticipant(agent)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-primary text-primary-foreground px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-90"
                          >
                            <UserPlus size={11} /> Inviter
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSoleAgent(agent);
                              onClose();
                            }}
                            className="rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] text-foreground hover:bg-muted"
                          >
                            Solo
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </MessageDialog>
  );
}
