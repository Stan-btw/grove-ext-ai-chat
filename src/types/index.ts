export type Mode = string;

export type AiRole = 'chat' | 'coding' | 'tool' | 'vision' | 'omni' | 'tts' | 'stt' | string;

export interface AiRoleStatus {
  role: AiRole;
  active: boolean;
  provider?: string;
  model?: string;
  label?: string;
  ready?: boolean;
  error?: string;
  port?: number;
  [key: string]: any;
}

export interface GroveAgent {
  id: string;
  name: string;
  icon?: string;
  backend?: string;
  avatarColor?: string;
  avatarIcon?: string;
  role?: string;
  description?: string;
  systemPrompt?: string;
  language?: string;
  voiceId?: string;
  model?: string;
  provider?: string;
  agentType?: string;
  tools?: string[];
  [key: string]: any;
}

export interface VoiceConfig {
  id: string;
  name: string;
  isDefault?: boolean;
  refAudioBase64?: string;
  refText?: string;
  [key: string]: any;
}

export interface GroveSettings {
  language?: string;
  theme?: string;
  accentColor?: string;
  userName?: string;
  defaultAgentId?: string;
  launcherAiAgentId?: string;
  aiRoles?: Record<string, any>;
  [key: string]: any;
}

export interface GroveNotification {
  id: string;
  title?: string;
  body?: string;
  message?: string;
  type?: string;
  scope?: string;
  createdAt?: string;
  timestamp?: number;
  source?: { kind?: string; label?: string; [key: string]: any };
  action?: { kind?: string; [key: string]: any };
  [key: string]: any;
}

export interface HistoryEntry {
  id: string;
  kind?: string;
  type?: string;
  timestamp?: number;
  [key: string]: any;
}

export type LauncherStatus =
  | 'idle'
  | 'thinking'
  | 'streaming'
  | 'speaking'
  | 'listening'
  | 'error'
  | string;
