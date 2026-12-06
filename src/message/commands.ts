import type { GroveAgent } from '../types';

/**
 * Slash commands available in the Message composer. The list powers both the
 * `/help` palette and the autocomplete menu that opens as soon as the draft
 * starts with `/` — one source of truth so a new command cannot be documented
 * in one place and missing from the other.
 */
export interface MessageCommand {
  /** Canonical name, including the leading slash (e.g. `/agents`). */
  name: string;
  /** One-line summary shown in the palette and the autocomplete menu. */
  description: string;
  /** Extra spellings accepted by the dispatcher. */
  aliases?: string[];
  /**
   * When set, accepting the completion appends a space so the command can take
   * an argument (e.g. `/agents billie`).
   */
  usage?: string;
}

export const MESSAGE_COMMANDS: MessageCommand[] = [
  {
    name: '/new',
    aliases: ['/reset'],
    description: 'Start a new conversation',
  },
  {
    name: '/sessions',
    aliases: ['/session', '/history'],
    description: 'Browse conversation history',
  },
  {
    name: '/agents',
    aliases: ['/agent', '/participants'],
    usage: '/agents [name]',
    description: 'Gérer les participants de la conversation ou basculer sur un agent',
  },
  {
    name: '/solo',
    aliases: ['/direct'],
    usage: '/solo [name]',
    description: 'Parler uniquement à un agent (tête-à-tête 1-à-1, ex: /solo billie)',
  },
  {
    name: '/add',
    aliases: ['/invite'],
    usage: '/add <name>',
    description: 'Ajouter un agent à la discussion (ex: /add opencode)',
  },
  {
    name: '/remove',
    aliases: ['/rm', '/kick'],
    usage: '/remove <name>',
    description: 'Retirer un agent de la discussion (ex: /remove opencode)',
  },
  {
    name: '/group',
    aliases: ['/team'],
    usage: '/group [on | off | <agent1> <agent2> | add <name> | remove <name>]',
    description: 'Activer, désactiver ou configurer le groupe (ex: /group billie opencode)',
  },
  {
    name: '/talk',
    aliases: ['/dialogue', '/rounds'],
    usage: '/talk [on | off | <rounds: 2-6>]',
    description: 'Control autonomous conversation between models (e.g. /talk on, /talk 4)',
  },
  {
    name: '/status',
    description: 'Check that the model server is still responding',
  },
  {
    name: '/model',
    description: 'Show the active model and backend',
  },
  {
    name: '/thinking',
    aliases: ['/think'],
    description: 'Toggle reasoning mode (thinking / direct)',
  },
  {
    name: '/stop',
    description: 'Stop the response currently being generated',
  },
  {
    name: '/export',
    description: 'Copy the whole conversation to the clipboard',
  },
  {
    name: '/clear',
    description: 'Delete the current conversation',
  },
  {
    name: '/help',
    aliases: ['/commands', '/?'],
    description: 'Show the command list',
  },
];

/** Matches an agent by exact id/name, then by a unique partial match. */
export function resolveAgent(agents: GroveAgent[], query: string): GroveAgent | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;

  const exact =
    agents.find((agent) => agent.id.toLowerCase() === needle) ??
    agents.find((agent) => agent.name.toLowerCase() === needle);
  if (exact) return exact;

  const matches = agents.filter(
    (agent) => agent.id.toLowerCase().includes(needle) || agent.name.toLowerCase().includes(needle)
  );
  return matches.length === 1 ? matches[0] : null;
}
