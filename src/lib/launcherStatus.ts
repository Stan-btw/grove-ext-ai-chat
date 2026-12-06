import type { GroveNotification, HistoryEntry } from '../types';

/**
 * Couche de statut du launcher — représentation commune des états, utilisée
 * uniquement pour l'affichage (notch compact, vue prioritaire, cartes).
 * Elle ne remplace JAMAIS la logique de recherche ni d'activation existante.
 */
export type LauncherStatus =
  | 'idle'
  | 'searching'
  | 'working'
  | 'waiting'
  | 'approval'
  | 'success'
  | 'error'
  | 'info';

export type LauncherStatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

/** Variable CSS de la couleur associée à un statut. */
export const STATUS_COLOR: Record<LauncherStatus, string> = {
  idle: 'var(--launcher-status-success)',
  success: 'var(--launcher-status-success)',
  working: 'var(--launcher-status-info)',
  waiting: 'var(--launcher-status-warning)',
  approval: 'var(--launcher-status-warning)',
  error: 'var(--launcher-status-danger)',
  info: 'var(--launcher-status-info)',
  searching: 'var(--launcher-status-info)',
};

/** Ton sémantique (pour ne jamais se reposer uniquement sur la couleur). */
export const STATUS_TONE: Record<LauncherStatus, LauncherStatusTone> = {
  idle: 'success',
  success: 'success',
  working: 'info',
  waiting: 'warning',
  approval: 'warning',
  error: 'danger',
  info: 'info',
  searching: 'info',
};

export const STATUS_LABEL: Record<LauncherStatus, string> = {
  idle: 'Repos',
  success: 'Terminé',
  working: 'En cours',
  waiting: 'En attente',
  approval: 'Approbation',
  error: 'Erreur',
  info: 'Information',
  searching: 'Recherche',
};

/** Priorité d'affichage : approbation > question/attente > erreur > actif > info > terminé > repos. */
const STATUS_PRIORITY: Record<LauncherStatus, number> = {
  approval: 0,
  waiting: 1,
  error: 2,
  working: 3,
  info: 4,
  success: 5,
  idle: 6,
  searching: 7,
};

/**
 * Une carte d'activité unifiée. Les actions sont RÉUTILISÉES depuis les flux
 * existants (activation d'un résultat, action de notification, focus fenêtre).
 */
export interface StatusItem {
  id: string;
  status: LauncherStatus;
  title: string;
  /** Projet / chemin concerné. */
  subtitle?: string;
  /** Nom de l'agent ou de l'application à l'origine de l'activité. */
  source?: string;
  icon?: string;
  timestamp?: number;
  /** Action principale (réutilise la logique existante). */
  action?: { label: string; run: () => void };
  /** Accès direct à la fenêtre / session concernée. */
  windowLabel?: string;
  /** Donnée brute transportée pour réactivation (ex: HistoryEntry, notification). */
  payload?: unknown;
}

export interface StatusItemSummary {
  approvals: number;
  questions: number;
  errors: number;
  unread: number;
  windows: number;
  modelsLoading: number;
  sandboxesRunning?: number;
}

const AI_HISTORY_KINDS = new Set(['ai', 'agent', 'agents-manager', 'anansi', 'openclaude']);

/** Le flux prioritaire ne montre que les activités produites par l'IA. */
export function isAiNotification(notification: GroveNotification): boolean {
  return (
    notification.scope === 'chat' ||
    notification.source?.kind === 'agent' ||
    notification.source?.kind === 'chat-session'
  );
}

export function isAiHistoryEntry(entry: HistoryEntry): boolean {
  return AI_HISTORY_KINDS.has(entry.kind);
}

const EMPTY_SUMMARY: StatusItemSummary = {
  approvals: 0,
  questions: 0,
  errors: 0,
  unread: 0,
  windows: 0,
  modelsLoading: 0,
  sandboxesRunning: 0,
};

/** Types de notification interprétés comme une demande d'approbation. */
const APPROVAL_TYPES = new Set([
  'approval',
  'approve',
  'approval-request',
  'patch',
  'composer-patch',
  'composer-command',
  'run-command',
]);

/** Types de notification interprétés comme une question en attente de réponse. */
const QUESTION_TYPES = new Set(['question', 'question-request', 'question-prompt', 'prompt']);

function timestampOf(value: string): number {
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
}

/** Rang de priorité d'un statut. */
export function statusPriority(status: LauncherStatus): number {
  return STATUS_PRIORITY[status] ?? STATUS_PRIORITY.idle;
}

/** Statut global dérivé du premier élément prioritaire (ou 'idle'). */
export function deriveStatus(items: StatusItem[]): LauncherStatus {
  if (items.length === 0) return 'idle';
  const sorted = [...items].sort((a, b) => statusPriority(a.status) - statusPriority(b.status));
  const top = sorted[0]?.status ?? 'idle';
  return top === 'searching' ? 'idle' : top;
}

/** Compteurs par catégorie pour le notch compact et la vue prioritaire. */
export function statusSummary(
  items: StatusItem[],
  extra: Partial<StatusItemSummary> = {}
): StatusItemSummary {
  const summary = { ...EMPTY_SUMMARY, ...extra };
  for (const item of items) {
    if (item.status === 'approval') summary.approvals += 1;
    else if (item.status === 'waiting') summary.questions += 1;
    else if (item.status === 'error') summary.errors += 1;
    else if (item.status === 'info') {
      const notification = item.payload as GroveNotification | undefined;
      if (notification?.status === 'unread') summary.unread += 1;
    }
  }
  return summary;
}

/**
 * Tri prioritaire (approbation → question → erreur → actif → info → terminé),
 * puis plus récent d'abord.
 */
export function rankStatusItems(items: StatusItem[]): StatusItem[] {
  return [...items].sort((a, b) => {
    const byPriority = statusPriority(a.status) - statusPriority(b.status);
    if (byPriority !== 0) return byPriority;
    return (b.timestamp ?? 0) - (a.timestamp ?? 0);
  });
}

function notificationStatus(n: GroveNotification): LauncherStatus {
  if (APPROVAL_TYPES.has(n.type)) return 'approval';
  if (QUESTION_TYPES.has(n.type)) return 'waiting';
  if (n.level === 'error') return 'error';
  if (n.level === 'warning') return 'waiting';
  return 'info';
}

function notificationSourceLabel(n: GroveNotification): string | undefined {
  if (n.source?.label) return n.source.label;
  if (n.source?.kind === 'agent') return 'Agent';
  if (n.scope === 'anansi') return 'Anansi';
  if (n.scope === 'wiki') return 'Wiki';
  return undefined;
}

/** Fenêtre directement focusable depuis une notification (si applicable). */
function notificationWindowLabel(n: GroveNotification): string | undefined {
  if (n.action?.kind === 'open-anansi' || n.scope === 'anansi') return 'anansi';
  if (n.action?.kind === 'open-wiki-draft' || n.action?.kind === 'open-wiki' || n.scope === 'wiki')
    return 'wiki';
  if (
    n.action?.kind === 'open-chat' ||
    n.scope === 'chat' ||
    n.source?.kind === 'agent' ||
    n.source?.kind === 'chat-session' ||
    n.type.startsWith('agent_')
  ) {
    return 'ai';
  }
  if (n.action?.kind === 'open-agents') return 'agents';
  if (n.action?.kind === 'open-canva') return 'canva';
  if (n.action?.kind === 'open-containers') return 'containers';
  if (n.action?.kind === 'open-settings') return 'settings';
  if (n.action?.kind === 'open-sysmon') return 'sysmon';
  if (n.action?.kind === 'open-editor') return 'editor';
  if (n.action?.kind === 'open-sheets') return 'sheets';
  if (n.action?.kind === 'open-vector') return 'vector';
  if (n.action?.kind === 'open-vault') return 'vault';
  return undefined;
}

/**
 * Convertit une notification non supprimée en carte d'activité. `onRunAction`
 * est fourni par l'appelant (le même runner que le panneau de notifications).
 */
export function notificationToStatusItem(
  n: GroveNotification,
  onRunAction: (n: GroveNotification) => void | Promise<void>
): StatusItem {
  return {
    id: `notif-${n.id}`,
    status: notificationStatus(n),
    title: n.title,
    subtitle: n.body && n.body !== n.title ? n.body : undefined,
    source: notificationSourceLabel(n),
    icon:
      n.level === 'error' ? '⚠' : n.level === 'success' ? '✓' : n.level === 'warning' ? '◍' : 'ℹ',
    timestamp: timestampOf(n.createdAt),
    windowLabel: notificationWindowLabel(n),
    action:
      n.action && n.action.kind !== 'none'
        ? { label: n.action.label, run: () => void onRunAction(n) }
        : {
            label:
              n.scope === 'chat' || n.source?.kind === 'agent' || n.type.startsWith('agent_')
                ? 'Open Chat'
                : n.scope === 'wiki' || n.type.startsWith('wiki')
                  ? 'Open Wiki'
                  : n.scope === 'anansi' || n.type.startsWith('anansi')
                    ? 'Open Anansi'
                    : 'Marquer lu',
            run: () => void onRunAction(n),
          },
    payload: n,
  };
}

/** Convertit une entrée d'historique (activité récente) en carte. */
export function historyToStatusItem(h: HistoryEntry): StatusItem {
  return {
    id: `recent-${h.id}`,
    status: 'success',
    title: h.title,
    subtitle: h.subtitle,
    icon: h.icon,
    timestamp: h.ts,
    payload: h,
  };
}
