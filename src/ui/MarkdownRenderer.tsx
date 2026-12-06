import React, { useEffect, useMemo, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight, vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, Eye, Code2, Loader2 } from 'lucide-react';
import {
  GenerativeWidgetEmbed,
  extractAgentEmbedSegments,
} from './GenerativeWidgetEmbed';
const t = (k: string, _p?: any) => k;

/** Tracks the app theme (data-theme attribute) so syntax colors stay readable. */
function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-theme') === 'dark'
      : false
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return isDark;
}

const WIDGET_LANGUAGES = new Set(['html-widget', 'widget', 'generative-ui']);

export function CodeBlock({ language, value }: { language: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const isDark = useIsDarkTheme();
  const normalizedLang = (language || 'text').toLowerCase();
  const isWidgetFence = WIDGET_LANGUAGES.has(normalizedLang);
  const isHtmlPreviewable =
    normalizedLang === 'html' && /<[a-z!][\s\S]*>/i.test(value);
  const [showHtmlPreview, setShowHtmlPreview] = useState(false);

  if (isWidgetFence) {
    return <GenerativeWidgetEmbed inlineHtml={value} isDark={isDark} />;
  }

  if (isHtmlPreviewable && showHtmlPreview) {
    return <GenerativeWidgetEmbed inlineHtml={value} title="HTML Preview" isDark={isDark} />;
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group rounded-lg overflow-hidden my-4 border border-border shadow-sm bg-card">
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/60 text-muted-foreground text-[11px] uppercase tracking-wider font-semibold select-none border-b border-border">
        <span>{language || 'text'}</span>
        <div className="flex items-center gap-2">
          {isHtmlPreviewable && (
            <button
              type="button"
              onClick={() => setShowHtmlPreview(true)}
              className="flex items-center gap-1 hover:text-foreground transition-colors bg-transparent border-none cursor-pointer"
              aria-label="Preview HTML"
            >
              <Eye size={12} />
              <span>{t('ui.preview')}</span>
            </button>
          )}
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 hover:text-foreground transition-colors bg-transparent border-none cursor-pointer"
            aria-label="Copy code"
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>
      <SyntaxHighlighter
        language={language || 'text'}
        style={isDark ? vscDarkPlus : oneLight}
        customStyle={{
          margin: 0,
          padding: '12px 16px',
          background: 'transparent',
          fontSize: '12px',
          lineHeight: '1.6',
        }}
        wrapLongLines={true}
      >
        {value}
      </SyntaxHighlighter>
    </div>
  );
}

// ── ThinkBlock ────────────────────────────────────────────────────────────────

/**
 * Parses <think>…</think> out of a raw content string.
 *   thinking  = text inside the think tag (may be partial during streaming)
 *   answer    = text after </think> (empty while tag not yet closed)
 *   open      = true while the think tag is open but not yet closed
 */
function parseThinkBlocks(content: string): {
  thinking: string;
  answer: string;
  open: boolean;
} {
  const openIdx = content.indexOf('<think>');
  if (openIdx === -1) return { thinking: '', answer: content, open: false };

  const closeIdx = content.indexOf('</think>');
  if (closeIdx === -1) {
    // Tag opened but not yet closed — still streaming the thinking phase
    return {
      thinking: content.slice(openIdx + 7),
      answer: '',
      open: true,
    };
  }

  return {
    thinking: content.slice(openIdx + 7, closeIdx),
    answer: content.slice(closeIdx + 8),
    open: false,
  };
}

export function ThinkBlock({
  thinking,
  open,
  durationSeconds,
}: {
  thinking: string;
  open: boolean;
  durationSeconds?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const startTimeRef = useRef<number | null>(null);
  const [elapsed, setElapsed] = useState<number>(0);
  const finalDurationRef = useRef<number | null>(durationSeconds ?? null);

  useEffect(() => {
    if (durationSeconds != null) {
      finalDurationRef.current = durationSeconds;
    }
  }, [durationSeconds]);

  useEffect(() => {
    if (open) {
      if (startTimeRef.current === null) {
        startTimeRef.current = Date.now();
      }
      const interval = setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsed(Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000)));
        }
      }, 500);
      return () => clearInterval(interval);
    } else {
      if (startTimeRef.current !== null && finalDurationRef.current === null) {
        finalDurationRef.current = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
      }
    }
  }, [open]);

  // If restored from history and duration not recorded, estimate from word count (~30 words/sec)
  const duration =
    finalDurationRef.current ??
    (open
      ? elapsed || 1
      : Math.max(1, Math.round(thinking.trim().split(/\s+/).filter(Boolean).length / 28)));

  if (open) {
    // Live streaming state — animated thinking pill with live seconds
    return (
      <div className="mb-2.5 flex items-center gap-2 select-none">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium border border-primary/25 bg-primary/5 text-primary-text/90 transition-colors">
          <Loader2 size={12} className="shrink-0 animate-spin opacity-80" />
          <span>Thinking ({duration}s)...</span>
        </div>
      </div>
    );
  }

  // Completed think block — collapsible "Thought for Xs >"
  return (
    <div className="mb-2.5 select-none">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="group inline-flex items-center gap-1.5 py-0.5 text-[12px] font-normal text-muted-foreground/80 hover:text-foreground transition-colors cursor-pointer bg-transparent border-none p-0"
      >
        <span>Thought for {duration}s</span>
        <span
          className="inline-block transition-transform duration-150 text-[11px] opacity-60 group-hover:opacity-100"
          style={{ transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
        >
          ›
        </span>
      </button>

      {expanded && (
        <div className="mt-2 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 text-[12px] leading-[1.65] font-mono text-muted-foreground whitespace-pre-wrap overflow-x-auto max-h-96">
          {thinking.trim()}
        </div>
      )}
    </div>
  );
}

// ── MarkdownRenderer ──────────────────────────────────────────────────────────

function resolveMarkdownImageSrc(src?: string): string | undefined {
  if (!src) return undefined;
  const trimmed = src.trim();
  if (
    !trimmed ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('asset:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  const localPath = trimmed.startsWith('file://')
    ? decodeURIComponent(trimmed.replace(/^file:\/\//, ''))
    : trimmed;
  if (localPath.startsWith('/')) {
    try {
      return typeof convertFileSrc === 'function' ? convertFileSrc(localPath) : localPath;
    } catch {
      return localPath;
    }
  }
  return trimmed;
}

const MD_COMPONENTS: React.ComponentProps<typeof ReactMarkdown>['components'] = {
  p: ({ children }) => (
    <p className="mb-3 leading-[1.6] text-foreground/95 last:mb-0">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 mb-4 space-y-1.5 text-foreground/90">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 mb-4 space-y-1.5 text-foreground/90">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-[1.6]">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => <em className="italic text-foreground/80">{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-[3px] border-primary/50 pl-4 py-1 my-4 text-muted-foreground italic bg-primary/5 rounded-r-md">
      {children}
    </blockquote>
  ),
  code({ className, children, ...props }) {
    const match = /language-([\w-]+)/.exec(className || '');
    const isBlock = match || String(children).includes('\n');
    if (isBlock) {
      const language = match ? match[1] : 'text';
      return <CodeBlock language={language} value={String(children).replace(/\n$/, '')} />;
    }
    return (
      <code
        className="bg-muted border border-border rounded-md px-1.5 py-0.5 text-[12.5px] font-mono text-primary-text"
        {...props}
      >
        {children}
      </code>
    );
  },
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary-text hover:text-primary-text/80 underline underline-offset-4 decoration-primary/30 hover:decoration-primary/80 transition-all"
    >
      {children}
    </a>
  ),
  h1: ({ children }) => (
    <h1 className="text-[18px] font-bold text-foreground mb-4 mt-6 first:mt-0 tracking-tight">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-[16px] font-semibold text-foreground mb-3 mt-5 first:mt-0 tracking-tight">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-[14px] font-semibold text-foreground/90 mb-2 mt-4 first:mt-0">
      {children}
    </h3>
  ),
  hr: () => <hr className="border-border my-5" />,
  table: ({ children }) => (
    <div className="overflow-x-auto my-4 rounded-lg border border-border">
      <table className="text-[13px] border-collapse w-full">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-border px-3 py-2 bg-muted/50 text-muted-foreground font-semibold text-left">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-border/60 px-3 py-2 text-foreground/90">{children}</td>
  ),
  img: ({ src, alt }) => {
    const resolved = resolveMarkdownImageSrc(src);
    if (!resolved) return null;
    return (
      <img
        src={resolved}
        alt={alt || ''}
        loading="lazy"
        className="my-3 max-h-[420px] max-w-full rounded-xl border border-border bg-card object-contain shadow-sm"
      />
    );
  },
};

export function MarkdownRenderer({
  content,
  streaming,
  onActionClick,
}: {
  content: string;
  /** Pass true while the message is still streaming so the think-pulse animates. */
  streaming?: boolean;
  onActionClick?: (actionText: string) => void;
}) {
  const isDark = useIsDarkTheme();
  const { thinking, answer, open } = parseThinkBlocks(content);
  const hasThink = thinking.length > 0;
  const bodyText = answer || (!hasThink ? content : '');
  const segments = useMemo(() => extractAgentEmbedSegments(bodyText), [bodyText]);

  const components = useMemo<React.ComponentProps<typeof ReactMarkdown>['components']>(() => ({
    ...MD_COMPONENTS,
    a: ({ href, children }) => {
      if (
        href?.startsWith('action:') ||
        href?.startsWith('suggest:') ||
        href?.startsWith('prompt:')
      ) {
        const promptText = decodeURIComponent(href.replace(/^(action|suggest|prompt):/, ''));
        return (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onActionClick?.(promptText);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 my-1 mr-1.5 text-[12px] font-medium rounded-lg border border-primary/30 bg-primary/10 text-primary-text hover:bg-primary/20 hover:border-primary/50 transition-all cursor-pointer select-none"
          >
            {children}
          </button>
        );
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary-text hover:text-primary-text/80 underline underline-offset-4 decoration-primary/30 hover:decoration-primary/80 transition-all"
        >
          {children}
        </a>
      );
    },
  }), [onActionClick]);

  return (
    <>
      {hasThink && <ThinkBlock thinking={thinking} open={open && !!streaming} />}
      {bodyText
        ? segments.map((seg, idx) =>
            seg.type === 'embed' ? (
              <GenerativeWidgetEmbed
                key={`embed-${idx}-${seg.src}`}
                src={seg.src}
                title={seg.title}
                isDark={isDark}
              />
            ) : (
              <ReactMarkdown
                key={`md-${idx}`}
                remarkPlugins={[remarkGfm]}
                components={components}
              >
                {seg.content}
              </ReactMarkdown>
            )
          )
        : null}
    </>
  );
}
