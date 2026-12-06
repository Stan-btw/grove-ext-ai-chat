export type { GroveAgent, GroveSettings, VoiceConfig, AiRole, AiRoleStatus } from '../types';
import type { GroveAgent } from '../types';

/** A file staged in the composer before the message is sent. */
export interface MessageAttachment {
  id: string;
  kind: 'image' | 'document';
  name: string;
  /** Data URL for images, raw text for documents. */
  value: string;
  /** Original file size in bytes, when available. */
  size?: number;
}

/** A single chronological step (thought or tool call) inside an assistant turn. */
export type MessageActivityStep =
  | {
      id: string;
      kind: 'thought';
      thinking: string;
      done: boolean;
      startTime: number;
      endTime?: number;
      durationSeconds?: number;
    }
  | {
      id: string;
      kind: 'tool';
      name: string;
      args?: unknown;
      result?: string;
      done: boolean;
      startTime: number;
      endTime?: number;
    };

/** A single turn rendered in the Message thread. */
export interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  images?: string[];
  documents?: Array<{ name: string; value: string }>;
  streaming?: boolean;
  cancelled?: boolean;
  error?: string;
  agentId?: string;
  agentName?: string;
  agentIcon?: string;
  agentAvatarColor?: string;
  agentBackend?: string;
  /** Chronological reflections (<think>) and tool calls executed during this turn. */
  steps?: MessageActivityStep[];
  /** Total elapsed work duration in seconds for this assistant turn. */
  workedSeconds?: number;
}

export interface MessageViewProps {
  /** Optional agent id from the URL (`?agentId=`). */
  initialAgentId?: string;
  /** Optional message to send as soon as the view is ready. */
  initialQuery?: string;
  /** Optional local file path to attach into the composer on mount (from Files / ecosystem). */
  initialAttachPath?: string;
  /** Lets the window chrome (topbar) mirror the active agent / stream state. */
  onChromeChange?: (state: MessageChromeState) => void;
  /** Explicit active agent passed from parent (e.g. Dashboard, Anansi, Vault) */
  activeAgent?: GroveAgent | null;
  /** Explicit session key from parent */
  sessionKey?: string;
  /** Context prefix injected into the conversation (e.g. workspace snapshot, vault notes) */
  contextPrefix?: string;
  /** Programmatic message sent once per id (e.g. Anansi "Fix with AI") */
  injectedMessage?: { id: string; content: string } | null;
  /** Embedded mode (e.g. Anansi / Vault sidebar: compact header and spacing) */
  embedded?: boolean;
  /** Standalone window mode */
  standalone?: boolean;
  /** Anansi composer mode (diff/command queue) */
  composer?: boolean;
  /** External close callback */
  onClose?: () => void;
  /** Optional custom agent switcher node */
  agentSwitcher?: React.ReactNode;
  /** Sidebar state for dashboard */
  sidebarOpen?: boolean;
  /** Sidebar toggle callback for dashboard */
  onToggleSidebar?: () => void;
  /** Callback when session metadata updates (title, preview, count, etc.) */
  onSessionMetaUpdate?: (meta: {
    title: string;
    preview: string;
    savedAt: number;
    messageCount: number;
    agentId?: string | null;
    agentName?: string;
    model?: string;
  }) => void;
  /** New chat callback from parent */
  onNewChat?: () => void;
  /** Select session callback */
  onSelectSession?: (key: string) => void;
  /** Fork session callback */
  onForkSession?: (newKey: string) => void;
  /** Optional starter prompts */
  starterPrompts?: string[];
}

/** State mirrored into the window topbar (avatar + agent name). */
export interface MessageChromeState {
  agent: GroveAgent | null;
  isStreaming: boolean;
  groupMode?: boolean;
  groupAgents?: GroveAgent[];
  participants?: GroveAgent[];
  estimatedTokens?: number;
  onOpenParticipants?: () => void;
}

export type MessageAgent = GroveAgent;
