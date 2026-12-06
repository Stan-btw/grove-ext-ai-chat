import type { AiRole, AiRoleStatus, GroveAgent, GroveSettings } from '../types';
import { getDefaultAgentFallbackName } from '../lib/defaultAgent';

export type MessageHealth = 'ok' | 'unreachable' | 'remote' | 'unknown';

export interface MessageRuntimeStatus {
  checkedAt: number;
  agentName: string;
  /** Session key the Rust backend knows this model by (`chat` or `agent:<id>`). */
  sessionKey: string;
  model: string;
  backend: 'llamacpp' | 'mlx' | 'openrouter' | 'opencode';
  running: boolean;
  loading: boolean;
  port?: number;
  pid?: number;
  mmproj?: string | null;
  health: MessageHealth;
  latencyMs?: number;
  /** Human-readable explanation, especially when something looks wrong. */
  detail?: string;
}

type LocalBackend = 'llamacpp' | 'mlx';

function backendLabel(backend: MessageRuntimeStatus['backend']): string {
  switch (backend) {
    case 'llamacpp':
      return 'llama.cpp';
    case 'mlx':
      return 'MLX';
    case 'openrouter':
      return 'OpenRouter';
    case 'opencode':
      return 'OpenCode';
  }
}

export function backendName(backend: MessageRuntimeStatus['backend']): string {
  return backendLabel(backend);
}

/** Compact model name for the status rows (path stripped, extension removed). */
export function modelLabel(model: string): string {
  if (!model) return 'not set';
  const base = model.split('/').pop() ?? model;
  return base.replace(/\.(gguf|safetensors|bin)$/i, '');
}

async function probeLocalServer(
  port: number,
  backend: LocalBackend
): Promise<{ ok: boolean; latencyMs: number }> {
  const started = performance.now();
  // llama.cpp exposes /health; MLX servers may only answer on /v1/models.
  const paths = backend === 'mlx' ? ['/health', '/v1/models'] : ['/health'];

  for (const path of paths) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'GET' });
      if (response.ok) {
        return { ok: true, latencyMs: Math.round(performance.now() - started) };
      }
    } catch {
      /* try the next path */
    }
  }

  return { ok: false, latencyMs: Math.round(performance.now() - started) };
}

function resolveTarget(settings: GroveSettings, agent: GroveAgent | null) {
  const useAgentModel = settings.aiAgentModelMode === 'agent-model' && Boolean(agent);
  if (useAgentModel && agent) {
    return {
      sessionKey: `agent:${agent.id}`,
      model: agent.model,
      backend: (agent.backend ?? settings.aiAgentBackend) as MessageRuntimeStatus['backend'],
      port: settings.aiRoles?.chat?.port,
    };
  }

  const role = settings.aiRoles?.chat;
  return {
    sessionKey: 'chat',
    model: role?.model ?? '',
    backend: (role?.backend ?? 'llamacpp') as MessageRuntimeStatus['backend'],
    port: role?.port,
  };
}

/**
 * Reads the live model status from the Rust backend and probes the local HTTP
 * server. This is what `/status` shows: not just "is the process running", but
 * whether it still answers requests. Cloud backends are not probed from the
 * webview; we only report whether their credentials are configured.
 */
export async function readMessageRuntimeStatus(
  agent: GroveAgent | null
): Promise<MessageRuntimeStatus> {
  const settings = await window.grove.settings.get();
  const target = resolveTarget(settings, agent);

  const bridgeAvailable = typeof window.grove.llama?.getStatus === 'function';
  let server: AiRoleStatus | null = null;
  if (bridgeAvailable) {
    try {
      server = await window.grove.llama.getStatus(target.sessionKey as AiRole);
    } catch {
      /* status is best-effort: the bridge may not be available in dev */
    }
  }

  const port = server?.port ?? target.port;
  const base: MessageRuntimeStatus = {
    checkedAt: Date.now(),
    agentName: agent?.name ?? getDefaultAgentFallbackName(),
    sessionKey: target.sessionKey,
    model: server?.model || target.model,
    backend: target.backend,
    running: Boolean(server?.running),
    loading: Boolean(server?.loading),
    port,
    pid: server?.pid as number | undefined,
    mmproj: server?.mmproj as string | null | undefined,
    health: 'unknown',
  };

  if (!bridgeAvailable) {
    return {
      ...base,
      detail: 'Runtime status is not available in this window.',
    };
  }

  if (target.backend === 'openrouter' || target.backend === 'opencode') {
    const hasKey = Boolean(settings.aiOpenRouterApiKey?.trim());
    return {
      ...base,
      health: 'remote',
      detail: hasKey
        ? 'Cloud backend configured — requests are sent directly to the provider.'
        : 'No API key configured. Add one in Settings → AI.',
    };
  }

  if (!server?.running) {
    return {
      ...base,
      health: 'unreachable',
      detail: 'The local server is stopped. The next message will load the model automatically.',
    };
  }

  if (!port) {
    return {
      ...base,
      health: 'unreachable',
      detail: 'The server is marked as running but no port was reported.',
    };
  }

  const probe = await probeLocalServer(port, target.backend as LocalBackend);
  return {
    ...base,
    health: probe.ok ? 'ok' : 'unreachable',
    latencyMs: probe.latencyMs,
    detail: probe.ok
      ? undefined
      : `No response from http://127.0.0.1:${port}. The next message will try to restart the server.`,
  };
}
