import type { GroveAgent } from '../types';

/**
 * Palette proposée dans AI Studio pour la couleur d'avatar des agents.
 * Les couleurs sont volontairement assez sombres pour que l'icône (emoji ou
 * symbole) reste lisible en blanc.
 */
export const AGENT_AVATAR_COLORS = [
  '#617253',
  '#56805D',
  '#496B8B',
  '#716C9B',
  '#965B2D',
  '#A84640',
  '#3F7F7A',
  '#B0873A',
  '#8A5A8F',
  '#4A6FA5',
  '#B5623C',
  '#5E6B78',
] as const;

export const DEFAULT_AGENT_AVATAR_COLOR = AGENT_AVATAR_COLORS[0];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

type AgentAvatarIdentity = Pick<GroveAgent, 'id' | 'name'> & { avatarColor?: string };

/** Returns a valid #RGB/#RRGGBB color, or null when the value cannot be used. */
export function normalizeAgentAvatarColor(color?: string | null): string | null {
  const value = color?.trim();
  if (!value || !HEX_COLOR_RE.test(value)) return null;
  if (value.length === 4) {
    const [, r, g, b] = value;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return value.toUpperCase();
}

function hashString(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/**
 * Resolves the color used to paint an agent avatar. Agents created before the
 * color feature (or with an invalid value) get a stable color derived from
 * their id/name instead of all falling back to the same swatch.
 */
export function getAgentAvatarColor(agent: AgentAvatarIdentity): string {
  const stored = normalizeAgentAvatarColor(agent.avatarColor);
  if (stored) return stored;
  const seed = agent.id || agent.name || 'agent';
  return AGENT_AVATAR_COLORS[hashString(seed) % AGENT_AVATAR_COLORS.length];
}

/** Picks a random palette color, used when creating a brand-new agent. */
export function pickAgentAvatarColor(): string {
  return AGENT_AVATAR_COLORS[Math.floor(Math.random() * AGENT_AVATAR_COLORS.length)];
}

function channelToLinear(channel: number) {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Contrasting foreground (white or near-black) for a background color. */
export function getAgentAvatarForeground(color: string): string {
  const normalized = normalizeAgentAvatarColor(color) ?? DEFAULT_AGENT_AVATAR_COLOR;
  const value = normalized.slice(1);
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  const luminance =
    0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
  return luminance > 0.55 ? '#111111' : '#FFFFFF';
}
