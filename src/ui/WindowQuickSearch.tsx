import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { cn } from '@grove/ui';
import { useI18n } from '@grove/ui';
import {
  filterAndGroupQuickSearchItems,
  isQuickSearchShortcut,
  type QuickSearchItem,
} from './quickSearchModel';

interface ParentSearchContextValue {
  parentItems: QuickSearchItem[];
  registerChild: (id: symbol) => () => void;
}

const ParentSearchContext = createContext<ParentSearchContextValue | null>(null);

/**
 * Allows a shell view (e.g. GroveDashboardView) to delegate ⌘K to an active
 * embedded child view while contributing its own top-level navigation items.
 */
export function QuickSearchScope({
  parentItems,
  onChildPresenceChange,
  children,
}: {
  parentItems: QuickSearchItem[];
  onChildPresenceChange?: (hasActiveChild: boolean) => void;
  children: React.ReactNode;
}) {
  const childrenSetRef = useRef<Set<symbol>>(new Set());

  const registerChild = useCallback(
    (id: symbol) => {
      childrenSetRef.current.add(id);
      onChildPresenceChange?.(childrenSetRef.current.size > 0);
      return () => {
        childrenSetRef.current.delete(id);
        onChildPresenceChange?.(childrenSetRef.current.size > 0);
      };
    },
    [onChildPresenceChange]
  );

  const value = useMemo(
    () => ({ parentItems, registerChild }),
    [parentItems, registerChild]
  );

  return (
    <ParentSearchContext.Provider value={value}>
      {children}
    </ParentSearchContext.Provider>
  );
}

function HighlightedLabel({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <>{text}</>;
  const indexSet = new Set(indices);
  return (
    <>
      {text.split('').map((char, idx) =>
        indexSet.has(idx) ? (
          <mark
            key={idx}
            className="rounded-xs bg-foreground/15 font-semibold text-inherit"
          >
            {char}
          </mark>
        ) : (
          <span key={idx}>{char}</span>
        )
      )}
    </>
  );
}

export interface WindowQuickSearchProps {
  items: QuickSearchItem[];
  placeholder?: string;
  emptyText?: string;
  footerLabel?: string;
  /** Controlled open state (optional — defaults to internal state toggled by ⌘K) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Disable listening to ⌘K (e.g. when a child scope owns ⌘K or window is unfocused) */
  shortcutEnabled?: boolean;
  /** Optional fallback action when pressing Enter on a query (e.g. web search or create note) */
  onSubmitRawQuery?: (query: string) => void;
  submitRawQueryLabel?: (query: string) => string;
}

export function WindowQuickSearch({
  items,
  placeholder: placeholderProp,
  emptyText: emptyTextProp,
  footerLabel,
  open: openProp,
  onOpenChange,
  shortcutEnabled = true,
  onSubmitRawQuery,
  submitRawQueryLabel,
}: WindowQuickSearchProps) {
  const { t } = useI18n();
  const placeholder = placeholderProp ?? t('ui.quickSearch.placeholder');
  const emptyText = emptyTextProp ?? t('ui.quickSearch.emptyText');
  const parentScope = useContext(ParentSearchContext);
  const instanceIdRef = useRef<symbol>(Symbol('WindowQuickSearch'));

  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = openProp ?? internalOpen;

  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(isOpen) : next;
      if (onOpenChange) onOpenChange(resolved);
      else setInternalOpen(resolved);
    },
    [isOpen, onOpenChange]
  );

  useEffect(() => {
    if (!parentScope || !shortcutEnabled) return;
    return parentScope.registerChild(instanceIdRef.current);
  }, [parentScope, shortcutEnabled]);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const combinedItems = useMemo(() => {
    if (!parentScope || parentScope.parentItems.length === 0) return items;
    const existingIds = new Set(items.map((i) => i.id));
    const extras = parentScope.parentItems.filter((i) => !existingIds.has(i.id));
    return [...items, ...extras];
  }, [items, parentScope]);

  const results = useMemo(
    () => filterAndGroupQuickSearchItems(combinedItems, query),
    [combinedItems, query]
  );

  const canSubmitRaw = Boolean(onSubmitRawQuery && query.trim().length > 0);
  const totalCount = results.flatList.length + (canSubmitRaw ? 1 : 0);

  useEffect(() => {
    if (!shortcutEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented && !isOpen) return;
      if (isQuickSearchShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        setOpen((prev) => !prev);
      } else if (isOpen && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutEnabled, isOpen, setOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const id = window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (selectedIndex >= totalCount && totalCount > 0) {
      setSelectedIndex(totalCount - 1);
    }
  }, [selectedIndex, totalCount]);

  useEffect(() => {
    if (!isOpen) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selectedIndex]);

  const executeIndex = useCallback(
    (idx: number) => {
      if (idx < results.flatList.length) {
        const target = results.flatList[idx];
        if (target) {
          setOpen(false);
          target.item.onSelect();
        }
        return;
      }
      if (canSubmitRaw && onSubmitRawQuery) {
        const trimmed = query.trim();
        setOpen(false);
        onSubmitRawQuery(trimmed);
      }
    },
    [results.flatList, canSubmitRaw, onSubmitRawQuery, query, setOpen]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (totalCount === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % totalCount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + totalCount) % totalCount);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeIndex(selectedIndex);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  let runningFlatIndex = -1;

  const modal = (
    <div
      data-quick-search-overlay="true"
      role="dialog"
      aria-modal="true"
      aria-label={placeholder}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-[220] flex items-start justify-center bg-black/35 p-4 pt-[13vh] backdrop-blur-[2px] select-none"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex w-full max-w-[540px] flex-col overflow-hidden rounded-xl border border-border/80 bg-card/95 text-foreground shadow-2xl backdrop-blur-xl animate-in fade-in-0 zoom-in-95 duration-150"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-border/70 px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground/70"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Effacer la recherche"
              className="flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="rounded border border-border/70 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ESC
            </kbd>
          )}
        </div>

        {/* Grouped Results */}
        <div ref={listRef} className="max-h-[340px] overflow-y-auto p-1.5">
          {totalCount === 0 ? (
            <div className="px-4 py-9 text-center text-xs text-muted-foreground">
              {emptyText}
            </div>
          ) : (
            <>
              {results.groupOrder.map((groupName) => (
                <div key={groupName} className="mb-1.5 last:mb-0">
                  <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
                    {groupName}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {results.grouped[groupName].map((entry) => {
                      runningFlatIndex += 1;
                      const flatIdx = runningFlatIndex;
                      const isSelected = flatIdx === selectedIndex;

                      return (
                        <button
                          key={entry.item.id}
                          type="button"
                          data-selected={isSelected ? 'true' : undefined}
                          onMouseEnter={() => setSelectedIndex(flatIdx)}
                          onClick={() => executeIndex(flatIdx)}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors',
                            isSelected
                              ? 'bg-primary text-primary-foreground'
                              : 'text-foreground hover:bg-muted/60'
                          )}
                        >
                          {entry.item.icon && (
                            <span
                              className={cn(
                                'flex size-4 shrink-0 items-center justify-center',
                                isSelected ? 'text-primary-foreground' : 'text-muted-foreground'
                              )}
                            >
                              {entry.item.icon}
                            </span>
                          )}
                          <div className="flex min-w-0 flex-1 items-baseline gap-2">
                            <span className="truncate font-medium">
                              <HighlightedLabel text={entry.item.label} indices={entry.indices} />
                            </span>
                            {entry.item.subtitle && (
                              <span
                                className={cn(
                                  'truncate text-[11px]',
                                  isSelected
                                    ? 'text-primary-foreground/70'
                                    : 'text-muted-foreground'
                                )}
                              >
                                {entry.item.subtitle}
                              </span>
                            )}
                          </div>
                          {entry.item.badge !== undefined && (
                            <span
                              className={cn(
                                'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                                isSelected
                                  ? 'bg-primary-foreground/15 text-primary-foreground'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {entry.item.badge}
                            </span>
                          )}
                          {entry.item.shortcut && (
                            <kbd
                              className={cn(
                                'shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px]',
                                isSelected
                                  ? 'border-primary-foreground/25 bg-primary-foreground/10 text-primary-foreground'
                                  : 'border-border bg-muted text-muted-foreground'
                              )}
                            >
                              {entry.item.shortcut}
                            </kbd>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {canSubmitRaw && (
                <div className="mt-1 border-t border-border/60 pt-1">
                  {(() => {
                    runningFlatIndex += 1;
                    const flatIdx = runningFlatIndex;
                    const isSelected = flatIdx === selectedIndex;
                    const trimmed = query.trim();
                    const label = submitRawQueryLabel
                      ? submitRawQueryLabel(trimmed)
                      : (t as (k: string, p?: Record<string, unknown>) => string)('ui.quickSearch.goToQuery', { query: trimmed });
                    return (
                      <button
                        type="button"
                        data-selected={isSelected ? 'true' : undefined}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        onClick={() => executeIndex(flatIdx)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : 'text-foreground hover:bg-muted/60'
                        )}
                      >
                        <span className="truncate font-medium">{label}</span>
                        <CornerDownLeft className="size-3.5 shrink-0 opacity-70" />
                      </button>
                    );
                  })()}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-3.5 py-1.5 text-[10.5px] text-muted-foreground">
          <div className="flex items-center gap-2">
            <span>↑↓ naviguer</span>
            <span className="opacity-40">·</span>
            <span>↵ ouvrir</span>
            <span className="opacity-40">·</span>
            <span>esc fermer</span>
          </div>
          <span className="font-mono text-[10px] opacity-80">{footerLabel ?? '⌘K'}</span>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
