import type { GroveAgent, GroveSettings } from '../types';
import {
  getDefaultAgentFallbackName,
  resolveDefaultAgent,
} from '../../lib/defaultAgent';
import { resolveAgent } from '../commands';
import { backendName, modelLabel } from '../status';
import type { MessageItem } from '../types';

export function writeLocalPref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private / quota */
  }
}

export interface SlashCommandContext {
  activeAgent: GroveAgent | null;
  agents: GroveAgent[];
  participants: GroveAgent[];
  isGroup: boolean;
  messages: MessageItem[];
  settings: GroveSettings | null;
  isRunning: boolean;
  agentDialogueEnabled: boolean;
  maxDialogueTurns: number;
  setParticipants: (next: GroveAgent[]) => void;
  setAgentDialogueEnabled: (enabled: boolean) => void;
  setMaxDialogueTurns: (turns: number) => void;
  setThinkingMode: React.Dispatch<React.SetStateAction<boolean>>;
  onNewConversation: () => void;
  onClearConversation: () => void;
  onSelectSoleAgent: (agent: GroveAgent) => void;
  onRemoveParticipant: (agentId: string) => void;
  onStop: () => void;
  openDialog: (dialog: 'sessions' | 'agents' | 'commands' | 'status') => void;
  setNotice: (msg: string) => void;
  setError: (msg: string) => void;
}

export function executeSlashCommand(line: string, ctx: SlashCommandContext): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('/')) return false;

  const [rawCommand, ...rest] = trimmed.split(/\s+/);
  const command = rawCommand.toLowerCase();
  const argText = rest.join(' ').trim();
  const args = argText.toLowerCase();

  if (command === '/new' || command === '/reset') {
    ctx.onNewConversation();
    ctx.setNotice('Started a new conversation.');
    return true;
  }

  if (command === '/clear') {
    ctx.onClearConversation();
    ctx.setNotice('Conversation deleted.');
    return true;
  }

  if (command === '/sessions' || command === '/session' || command === '/history') {
    ctx.openDialog('sessions');
    return true;
  }

  if (command === '/agents' || command === '/agent' || command === '/participants') {
    if (!argText) {
      ctx.openDialog('agents');
      return true;
    }
    const target = resolveAgent(ctx.agents, argText);
    if (!target) {
      ctx.setError(`No agent matches “${argText}”. Type /agents to pick one from the list.`);
      return true;
    }
    ctx.onSelectSoleAgent(target);
    return true;
  }

  if (command === '/solo' || command === '/direct') {
    if (!argText) {
      if (!ctx.isGroup) {
        ctx.setNotice(
          `Vous êtes déjà en conversation solo avec ${ctx.activeAgent?.name ?? getDefaultAgentFallbackName()}.`
        );
        return true;
      }
      const primary =
        ctx.activeAgent ?? resolveDefaultAgent(ctx.agents, ctx.settings?.defaultAgentId);
      if (primary) {
        ctx.setParticipants([primary]);
        ctx.setNotice(`Passé en conversation solo avec ${primary.name}.`);
      }
      return true;
    }
    const target = resolveAgent(ctx.agents, argText);
    if (!target) {
      ctx.setError(`Agent “${argText}” introuvable.`);
      return true;
    }
    ctx.setParticipants([target]);
    ctx.setNotice(`Passé en conversation solo avec ${target.name}.`);
    return true;
  }

  if (command === '/add' || command === '/invite') {
    if (!argText) {
      ctx.openDialog('agents');
      return true;
    }
    const target = resolveAgent(ctx.agents, argText);
    if (!target) {
      ctx.setError(`Agent “${argText}” introuvable.`);
      return true;
    }
    if (ctx.participants.some((a) => a.id === target.id)) {
      ctx.setNotice(`${target.name} participe déjà à la conversation.`);
      return true;
    }
    const next = [...ctx.participants, target];
    ctx.setParticipants(next);
    ctx.setNotice(`${target.name} a été ajouté à la conversation (${next.map((a) => a.name).join(' & ')}).`);
    return true;
  }

  if (command === '/remove' || command === '/rm' || command === '/kick') {
    if (!argText) {
      ctx.openDialog('agents');
      return true;
    }
    const target = resolveAgent(ctx.agents, argText);
    if (!target) {
      ctx.setError(`Agent “${argText}” introuvable.`);
      return true;
    }
    if (!ctx.participants.some((a) => a.id === target.id)) {
      ctx.setNotice(`${target.name} ne fait pas partie de la conversation.`);
      return true;
    }
    ctx.onRemoveParticipant(target.id);
    return true;
  }

  if (command === '/group' || command === '/team') {
    if (!argText) {
      ctx.openDialog('agents');
      return true;
    }
    if (args === 'off') {
      const keep = ctx.participants[0] ?? ctx.agents[0];
      if (keep) ctx.setParticipants([keep]);
      ctx.setNotice(ctx.isGroup ? `Mode groupe désactivé. Conversation solo avec ${keep?.name}.` : 'Déjà en conversation solo.');
      return true;
    }
    if (args === 'on') {
      if (ctx.isGroup) {
        ctx.setNotice(`Mode groupe déjà actif (${ctx.participants.map((a) => a.name).join(' & ')}).`);
        return true;
      }
      const other =
        ctx.agents.find((a) => a.id === 'vault-agent' || a.backend === 'opencode' || a.name.toLowerCase().includes('opencode')) ??
        ctx.agents.find((a) => a.id !== ctx.activeAgent?.id);
      if (other && ctx.activeAgent) {
        const next = [ctx.activeAgent, other];
        ctx.setParticipants(next);
        ctx.setNotice(`Mode groupe activé (${next.map((a) => a.name).join(' & ')}).`);
      } else {
        ctx.openDialog('agents');
      }
      return true;
    }
    if (args.startsWith('add ')) {
      return executeSlashCommand(`/add ${argText.slice(4)}`, ctx);
    }
    if (args.startsWith('remove ') || args.startsWith('rm ')) {
      return executeSlashCommand(`/remove ${argText.replace(/^(remove|rm)\s+/i, '')}`, ctx);
    }
    const resolved = argText
      .split(/\s+/)
      .map((t) => resolveAgent(ctx.agents, t))
      .filter((a): a is GroveAgent => Boolean(a))
      .filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i);
    if (resolved.length < 2) {
      ctx.setError('Spécifiez au moins deux agents valides (ex: /group billie opencode) ou /group on|off.');
      return true;
    }
    ctx.setParticipants(resolved);
    ctx.setNotice(`Groupe configuré avec : ${resolved.map((a) => a.name).join(' & ')}.`);
    return true;
  }

  if (command === '/talk' || command === '/dialogue' || command === '/rounds') {
    if (!argText || args === 'on') {
      ctx.setAgentDialogueEnabled(true);
      writeLocalPref('grove:message:agentDialogue', 'true');
      ctx.setNotice(`Dialogue autonome entre agents activé (jusqu'à ${ctx.maxDialogueTurns} tours).`);
      return true;
    }
    if (args === 'off') {
      ctx.setAgentDialogueEnabled(false);
      writeLocalPref('grove:message:agentDialogue', 'false');
      ctx.setNotice("Dialogue autonome désactivé. Chaque agent ne répondra qu'une seule fois.");
      return true;
    }
    const num = parseInt(args, 10);
    if (!isNaN(num) && num >= 2 && num <= 6) {
      ctx.setMaxDialogueTurns(num);
      ctx.setAgentDialogueEnabled(true);
      writeLocalPref('grove:message:maxDialogueTurns', String(num));
      writeLocalPref('grove:message:agentDialogue', 'true');
      ctx.setNotice(`Nombre maximal de tours fixé à ${num}.`);
      return true;
    }
    ctx.setNotice(`Usage: /talk [on | off | 2-6]. Actuel : ${ctx.agentDialogueEnabled ? `activé (${ctx.maxDialogueTurns} tours)` : 'désactivé'}.`);
    return true;
  }

  if (command === '/status') {
    ctx.openDialog('status');
    return true;
  }

  if (command === '/model') {
    const useAgentModel = ctx.settings?.aiAgentModelMode === 'agent-model' && Boolean(ctx.activeAgent);
    const model = useAgentModel ? (ctx.activeAgent?.model ?? '') : (ctx.settings?.aiRoles?.chat?.model ?? ctx.activeAgent?.model ?? '');
    const backend = (useAgentModel ? ctx.activeAgent?.backend : ctx.settings?.aiRoles?.chat?.backend) ?? ctx.settings?.aiAgentBackend ?? 'llamacpp';
    ctx.setNotice(`Model: ${modelLabel(model)} · ${backendName(backend as Parameters<typeof backendName>[0])}. Type /status for server health.`);
    return true;
  }

  if (command === '/stop') {
    if (!ctx.isRunning) {
      ctx.setNotice('Nothing is running right now.');
      return true;
    }
    ctx.onStop();
    ctx.setNotice('Stopped.');
    return true;
  }

  if (command === '/export') {
    if (ctx.messages.length === 0) {
      ctx.setNotice('Nothing to export yet.');
      return true;
    }
    if (!navigator.clipboard?.writeText) {
      ctx.setError('Clipboard access is not available in this window.');
      return true;
    }
    const transcript = ctx.messages
      .map((m) => `${m.role === 'user' ? 'You' : m.agentName || ctx.activeAgent?.name || 'Assistant'}:\n${m.content}`)
      .join('\n\n');
    void navigator.clipboard.writeText(transcript).then(
      () => ctx.setNotice('Conversation copied to the clipboard.'),
      () => ctx.setError('Could not copy the conversation to the clipboard.')
    );
    return true;
  }

  if (command === '/think' || command === '/thinking') {
    ctx.setThinkingMode((prev) => {
      const next = args === 'on' || args === 'true' || args === '1' ? true : args === 'off' || args === 'false' || args === '0' ? false : !prev;
      writeLocalPref('grove:message:thinking', String(next));
      return next;
    });
    return true;
  }

  if (command === '/help' || command === '/commands' || command === '/?') {
    ctx.openDialog('commands');
    return true;
  }

  ctx.setError(`Unknown command: ${rawCommand}. Type /help for the list of commands.`);
  return true;
}
