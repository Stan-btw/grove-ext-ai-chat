import type {
  FileContextAction,
  FileContextActionContext,
  FileContextActionEntry,
} from '../types/extensions';
import {
  emitExtensionEvent,
  emitIfExtensionWindowOpen,
} from '../ui/windowHandoff';

function getTargetFiles(ctx: FileContextActionContext): FileContextActionEntry[] {
  const list = ctx.entries.length > 0 ? ctx.entries : ctx.entry ? [ctx.entry] : [];
  return list.filter((e) => !e.isDirectory);
}

async function sendFilesToMessage(
  ctx: FileContextActionContext,
  promptQuery?: string
): Promise<void> {
  const files = getTargetFiles(ctx);
  if (files.length === 0) return;
  if (!window.grove?.message?.openWindow) {
    ctx.notify('Message indisponible dans cet environnement.');
    return;
  }

  try {
    const first = files[0];
    const alreadyOpen = await emitIfExtensionWindowOpen('message', 'grove://message-attach-file', {
      path: first.path,
      name: first.name,
      kind: first.kind,
    });
    await window.grove.message.openWindow(
      alreadyOpen ? {} : { attachPath: first.path, query: promptQuery }
    );
    for (const extra of files.slice(1)) {
      await emitExtensionEvent('grove://message-attach-file', {
        path: extra.path,
        name: extra.name,
        kind: extra.kind,
      });
    }
    ctx.notify(
      files.length === 1
        ? `« ${first.name} » envoyé vers Message`
        : `${files.length} fichiers envoyés vers Message`
    );
  } catch (err) {
    ctx.notify(`Envoi vers Message impossible : ${String(err)}`);
  }
}

async function organizeFolderWithAi(ctx: FileContextActionContext): Promise<void> {
  const folder = ctx.entry?.isDirectory ? ctx.entry.path : ctx.targetDir;
  if (!window.grove?.message?.openWindow || !window.grove?.files?.listDir) return;
  try {
    const entries = await window.grove.files.listDir(folder, false);
    const sample = entries
      .slice(0, 60)
      .map((e) => `- ${e.isDirectory ? '[Dossier] ' : ''}${e.name} (${e.kind})`)
      .join('\n');
    const query = `Propose un plan de rangement clair (sous-dossiers + tags Finder suggérés) pour le dossier "${folder}" contenant ${entries.length} éléments :\n${sample}`;
    await window.grove.message.openWindow({ query });
    ctx.notify('Plan de rangement demandé dans Message');
  } catch (err) {
    ctx.notify(`Analyse IA impossible : ${String(err)}`);
  }
}

const isMessageAvailable = () =>
  typeof window !== 'undefined' && Boolean(window.grove?.message?.openWindow);

export const MESSAGE_FILE_CONTEXT_ACTIONS: FileContextAction[] = [
  {
    id: 'message.send-file',
    extensionId: 'message',
    label: (ctx) => {
      const files = getTargetFiles(ctx);
      if (files.length > 1) return `Envoyer ${files.length} fichiers vers Message`;
      return ctx.entry?.kind === 'image' ? 'Envoyer l’image vers Message' : 'Envoyer vers Message';
    },
    description: 'Joindre dans une conversation Grove Message',
    icon: 'message',
    group: 'send',
    priority: 20,
    match: { target: 'file' },
    isAvailable: isMessageAvailable,
    run: (ctx) => sendFilesToMessage(ctx),
  },
  {
    id: 'message.ai-summarize',
    extensionId: 'message',
    label: 'Résumer avec l’IA',
    description: 'Envoyer ce document à Message et générer un résumé concis',
    icon: 'sparkle',
    group: 'utility',
    priority: 10,
    match: { target: 'file', kinds: ['text', 'code', 'pdf'] },
    isAvailable: isMessageAvailable,
    run: (ctx) =>
      sendFilesToMessage(
        ctx,
        `Résume de façon claire et structurée le fichier « ${ctx.entry?.name ?? ''} » en mettant en avant les points clés.`
      ),
  },
  {
    id: 'message.ai-ocr-image',
    extensionId: 'message',
    label: 'Décrire / OCR cette image',
    description: 'Analyser cette image et extraire tout texte visible via Message',
    icon: 'sparkle',
    group: 'utility',
    priority: 12,
    match: { target: 'file', kinds: ['image'] },
    isAvailable: isMessageAvailable,
    run: (ctx) =>
      sendFilesToMessage(
        ctx,
        `Analyse cette image (« ${ctx.entry?.name ?? ''} ») : décris-la brièvement et extrais tout le texte visible (OCR).`
      ),
  },
  {
    id: 'message.ai-organize-folder',
    extensionId: 'message',
    label: 'Proposer un rangement IA',
    description: 'Demander à l’IA un plan de classement pour ce dossier',
    icon: 'sparkle',
    group: 'utility',
    priority: 15,
    when: ({ entry }) => entry === null || entry.isDirectory,
    isAvailable: isMessageAvailable,
    run: organizeFolderWithAi,
  },
];
