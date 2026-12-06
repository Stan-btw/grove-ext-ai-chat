import React, { useState } from 'react';
import { GroveAgentAvatar } from '../../avatar/GroveAgentAvatar';
import { getAgentAvatarColor } from '../../lib/agentAvatar';
import type { GroveAgent } from '../types';

export interface MessageAgentStackProps {
  agents: GroveAgent[];
  size?: number;
  isStreaming?: boolean;
  onClick?: () => void;
  className?: string;
}

export function MessageAgentStack({
  agents,
  size = 18,
  isStreaming = false,
  onClick,
  className = '',
}: MessageAgentStackProps) {
  const [isHovered, setIsHovered] = useState(false);

  if (agents.length === 0) return null;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onClick?.();
  };

  const stopDrag = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  if (agents.length === 1) {
    const single = agents[0];
    return (
      <button
        type="button"
        data-no-drag="true"
        onClick={handleClick}
        onPointerDown={stopDrag}
        onMouseDown={stopDrag}
        title={`${single.name} — Gérer les participants & agents`}
        aria-label={`${single.name} — Gérer les participants & agents`}
        className={`inline-flex cursor-pointer items-center justify-center rounded-full border-none bg-transparent p-0.5 transition-transform hover:scale-105 ${className}`}
      >
        <GroveAgentAvatar
          size={size}
          status={isStreaming ? 'working' : 'idle'}
          animate
          mode="ai"
          reactions={false}
          onClick={handleClick}
          color={getAgentAvatarColor(single)}
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      data-no-drag="true"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleClick}
      onPointerDown={stopDrag}
      onMouseDown={stopDrag}
      title={`Groupe (${agents.map((a) => a.name).join(' & ')}) — Gérer les participants`}
      aria-label="Gérer les participants du groupe"
      className={`inline-flex cursor-pointer items-center rounded-full border-none bg-transparent p-0.5 ${className}`}
    >
      <span className="relative inline-flex items-center">
        {agents.map((agent, index) => {
          const marginLeft =
            index === 0
              ? 0
              : isHovered
                ? Math.max(4, Math.round(size * 0.28))
                : -Math.round(size * 0.44);
          return (
            <span
              key={agent.id}
              style={{
                zIndex: agents.length - index,
                marginLeft,
                transition: 'margin 240ms cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
              className="relative inline-flex items-center drop-shadow-sm"
            >
              <GroveAgentAvatar
                size={size}
                status={isStreaming ? 'working' : 'idle'}
                animate
                mode="ai"
                reactions={false}
                onClick={handleClick}
                color={getAgentAvatarColor(agent)}
              />
            </span>
          );
        })}
      </span>
    </button>
  );
}
