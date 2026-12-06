import React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@grove/ui';

export interface SidebarSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  /** Optional callback when user clicks the ⌘K pill to open floating search */
  onOpenQuickSearch?: () => void;
  shortcutHint?: string;
  className?: string;
  inputClassName?: string;
  ariaLabel?: string;
}

/**
 * Shared Graphite & Zinc search input for window navigation sidebars.
 */
export function SidebarSearchInput({
  value,
  onChange,
  placeholder = 'Rechercher…',
  inputRef,
  onOpenQuickSearch,
  shortcutHint = '⌘K',
  className,
  inputClassName,
  ariaLabel,
}: SidebarSearchInputProps) {
  return (
    <div className={cn('relative flex items-center', className)}>
      <Search
        size={13}
        className="pointer-events-none absolute left-2.5 text-muted-foreground/75"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        value={value}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault();
            e.stopPropagation();
            onChange('');
          }
        }}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        className={cn(
          'grove-glass-input h-7.5 w-full rounded-[8px] pl-8 pr-9 text-[12px] text-foreground outline-none placeholder:text-foreground/45',
          inputClassName
        )}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Effacer la recherche"
          aria-label="Effacer la recherche"
          className="absolute right-2 flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
        >
          <X size={12} />
        </button>
      ) : shortcutHint ? (
        onOpenQuickSearch ? (
          <button
            type="button"
            onClick={onOpenQuickSearch}
            title={`Recherche flottante (${shortcutHint})`}
            aria-label={`Ouvrir la recherche flottante (${shortcutHint})`}
            className="absolute right-1.5 cursor-pointer rounded border border-border/60 bg-foreground/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-muted-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            {shortcutHint}
          </button>
        ) : (
          <span className="pointer-events-none absolute right-2.5 font-mono text-[10px] font-medium text-muted-foreground/55">
            {shortcutHint}
          </span>
        )
      ) : null}
    </div>
  );
}
