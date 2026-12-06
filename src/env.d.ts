/// <reference types="vite/client" />

declare module '@grove/ui' {
  import type { ComponentType, ReactNode } from 'react';
  export interface ContextMenuEntry {
    type?: 'item' | 'separator' | 'submenu' | 'header';
    label?: string;
    icon?: ReactNode;
    sfSymbol?: string;
    shortcut?: string;
    disabled?: boolean;
    danger?: boolean;
    onClick?: () => void;
    onSelect?: () => void;
    items?: ContextMenuEntry[];
  }
  export interface WindowFrameController {
    toggleSidebar: () => void;
    setSidebarOpen?: (open: boolean) => void;
    [key: string]: any;
  }
  export const WindowFrame: ComponentType<Record<string, unknown>> & { NoDrag: ComponentType<Record<string, unknown>> };
  export const Button: ComponentType<Record<string, unknown>>;
  export const ContextMenu: ComponentType<Record<string, unknown>>;
  export function openNativeContextMenu(entries: ContextMenuEntry[]): Promise<boolean>;
  export function cn(...inputs: unknown[]): string;
}

interface Window {
  grove?: any;
}
