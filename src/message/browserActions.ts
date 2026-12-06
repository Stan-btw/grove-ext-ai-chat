import type { BrowserAction } from '../types/extensions';

const isMessageAvailable = () =>
  typeof window !== 'undefined' && Boolean(window.grove?.message?.openWindow);

export const MESSAGE_BROWSER_ACTIONS: BrowserAction[] = [
  {
    id: 'message.explain-selection',
    extensionId: 'message',
    label: 'Expliquer / Résumer avec l’IA',
    description: 'Envoyer cet extrait à Grove Message pour analyse',
    icon: 'sparkle',
    surfaces: ['page-menu'],
    priority: 12,
    match: { targets: ['selection'], httpOnly: false },
    isAvailable: isMessageAvailable,
    run: async (ctx) => {
      const snippet = (ctx.selectionText ?? '').trim().slice(0, 3000);
      if (!snippet) return;
      const query = `Explique et résume clairement cet extrait issu de « ${ctx.title || ctx.url} » (${ctx.url}) :\n\n« ${snippet} »`;
      await window.grove?.message?.openWindow?.({ query });
      ctx.notify('Extrait envoyé vers Message');
    },
  },
  {
    id: 'message.summarize-page',
    extensionId: 'message',
    label: 'Discuter de cette page (Message)',
    description: 'Ouvrir Grove Message avec le lien de cette page',
    icon: 'message',
    surfaces: ['page-menu', 'tab-menu'],
    priority: 20,
    match: { targets: ['page'] },
    isAvailable: isMessageAvailable,
    run: async (ctx) => {
      const query = `Résume et analyse cette page web : ${ctx.title ? `${ctx.title} — ` : ''}${ctx.url}`;
      await window.grove?.message?.openWindow?.({ query });
      ctx.notify('Page envoyée vers Message');
    },
  },
];
