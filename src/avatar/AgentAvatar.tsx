import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@grove/ui';
import {
  DEFAULT_AGENT_AVATAR_COLOR,
  getAgentAvatarColor,
  getAgentAvatarForeground,
  normalizeAgentAvatarColor,
} from '../lib/agentAvatar';
import type { GroveAgent } from '../types';

type AgentAvatarAgent = Pick<GroveAgent, 'id' | 'name' | 'icon'> & { avatarColor?: string };

interface AgentAvatarBaseProps {
  /** Width and height in pixels. Omit to size the avatar with CSS classes. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  /** Extra overlay, e.g. a live-status dot. */
  children?: ReactNode;
}

type AgentAvatarIdentityProps =
  | {
      /** Use the identity (icon, name, stored color) of an agent. */
      agent: AgentAvatarAgent;
      /** Override the agent's background color. */
      color?: string;
      /** Override the agent's icon. */
      icon?: string;
      /** Override the agent's name (used for the title/initial). */
      name?: string;
    }
  | {
      /** Paint the avatar with this color without requiring a full agent. */
      color: string;
      agent?: never;
      icon?: string;
      name?: string;
    };

export type AgentAvatarProps = AgentAvatarBaseProps & AgentAvatarIdentityProps;

/**
 * Circular/square identity tile for a Grove agent. Pass either an `agent` or a
 * raw `color` (plus optional `icon`/`name`) and the icon is painted on top in
 * a contrasting color.
 */
export function AgentAvatar({
  agent,
  color,
  icon,
  name,
  size,
  className,
  style,
  children,
}: AgentAvatarProps) {
  const background =
    normalizeAgentAvatarColor(color) ??
    (agent ? getAgentAvatarColor(agent) : DEFAULT_AGENT_AVATAR_COLOR);
  const foreground = getAgentAvatarForeground(background);
  const label = name ?? agent?.name ?? '';
  const glyph = icon || agent?.icon || label.trim().slice(0, 1).toUpperCase() || '✦';

  return (
    <div
      className={cn('relative flex shrink-0 select-none items-center justify-center', className)}
      style={{
        ...(size
          ? {
              width: size,
              height: size,
              fontSize: Math.max(10, Math.round(size * 0.45)),
            }
          : null),
        backgroundColor: background,
        color: foreground,
        ...style,
      }}
      title={label || undefined}
      aria-label={label || undefined}
    >
      <span aria-hidden className="leading-none">
        {String(glyph)}
      </span>
      {children}
    </div>
  );
}

export default AgentAvatar;
