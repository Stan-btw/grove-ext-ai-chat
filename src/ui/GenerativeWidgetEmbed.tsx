import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Eye, RotateCw, Sparkles } from 'lucide-react';
import { useI18n } from '@grove/ui';

export type ContentSegment =
  | { type: 'markdown'; content: string }
  | { type: 'embed'; src: string; title?: string };

const AGENT_EMBED_RE =
  /<agent-embed\b([^>]*?)(?:\/>|>([\s\S]*?)<\/agent-embed>)/gi;

function parseAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = attrs.match(re);
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

/**
 * Splits markdown content around `<agent-embed src="...">` tags so each embed
 * renders as a live sandboxed HTML/CSS/JS widget.
 */
export function extractAgentEmbedSegments(content: string): ContentSegment[] {
  if (!content || !content.includes('<agent-embed')) {
    return [{ type: 'markdown', content }];
  }

  const segments: ContentSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(AGENT_EMBED_RE.source, 'gi');

  while ((match = re.exec(content)) !== null) {
    if (match.index > lastIndex) {
      const slice = content.slice(lastIndex, match.index);
      if (slice.trim()) {
        segments.push({ type: 'markdown', content: slice });
      }
    }
    const attrs = match[1] ?? '';
    const src = parseAttr(attrs, 'src') ?? '';
    const title = parseAttr(attrs, 'title');
    if (src) {
      segments.push({ type: 'embed', src, title });
    }
    lastIndex = re.lastIndex;
  }

  if (lastIndex < content.length) {
    const tail = content.slice(lastIndex);
    if (tail.trim()) {
      segments.push({ type: 'markdown', content: tail });
    }
  }

  return segments.length > 0 ? segments : [{ type: 'markdown', content }];
}

/** Converts a `file:///Users/...` URL or raw path into a filesystem path for `anansi.readFile`. */
export function resolveWidgetFilePath(src: string): string {
  const trimmed = src.trim();
  if (trimmed.startsWith('file://')) {
    try {
      const url = new URL(trimmed);
      return decodeURIComponent(url.pathname);
    } catch {
      return decodeURIComponent(trimmed.replace(/^file:\/\//, ''));
    }
  }
  return trimmed;
}

const THEME_TOKEN_NAMES = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--destructive',
  '--destructive-foreground',
  '--border',
  '--input',
  '--ring',
  '--success',
  '--warning',
  '--danger',
  '--info',
  '--ai',
  '--font-sans',
  '--font-mono',
] as const;

function collectHostThemeCss(isDark: boolean): string {
  const fallbacks: Record<string, string> = isDark
    ? {
        '--background': '#09090b',
        '--foreground': '#fafafa',
        '--card': '#18181b',
        '--card-foreground': '#fafafa',
        '--popover': '#1f1f23',
        '--popover-foreground': '#fafafa',
        '--primary': '#fafafa',
        '--primary-foreground': '#09090b',
        '--secondary': '#27272a',
        '--secondary-foreground': '#fafafa',
        '--muted': '#1f1f23',
        '--muted-foreground': '#a1a1aa',
        '--accent': '#52525b',
        '--accent-foreground': '#fafafa',
        '--border': '#27272a',
        '--input': '#27272a',
        '--ring': '#d4d4d8',
        '--font-sans': "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        '--font-mono': "'JetBrains Mono', monospace",
      }
    : {
        '--background': '#f4f4f5',
        '--foreground': '#18181b',
        '--card': '#ffffff',
        '--card-foreground': '#18181b',
        '--popover': '#ffffff',
        '--popover-foreground': '#18181b',
        '--primary': '#18181b',
        '--primary-foreground': '#fafafa',
        '--secondary': '#ececee',
        '--secondary-foreground': '#18181b',
        '--muted': '#f4f4f5',
        '--muted-foreground': '#71717a',
        '--accent': '#18181b',
        '--accent-foreground': '#fafafa',
        '--border': 'rgba(24, 24, 27, 0.08)',
        '--input': 'rgba(24, 24, 27, 0.1)',
        '--ring': '#18181b',
        '--font-sans': "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        '--font-mono': "'JetBrains Mono', monospace",
      };

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const style = getComputedStyle(document.documentElement);
    for (const token of THEME_TOKEN_NAMES) {
      const value = style.getPropertyValue(token).trim();
      if (value) {
        fallbacks[token] = value;
      }
    }
  }

  const vars = Object.entries(fallbacks)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  return `:root {\n  color-scheme: ${isDark ? 'dark' : 'light'};\n${vars}\n}\nbody {\n  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, sans-serif);\n  color: var(--foreground);\n  margin: 0;\n}`;
}

/**
 * Wraps raw HTML (either a full document or a fragment) with Grove's live theme
 * tokens and an automatic height-reporting bridge for the parent iframe.
 */
export function buildWidgetSrcDoc(rawHtml: string, isDark: boolean, embedId: string): string {
  const themeCss = collectHostThemeCss(isDark);
  const themeClass = isDark ? 'dark' : 'light';

  const resizeScript = `<script>
(function() {
  var id = ${JSON.stringify(embedId)};
  var lastHeight = 0;
  function report() {
    var body = document.body;
    var docEl = document.documentElement;
    if (!body || !docEl) return;
    var h = Math.ceil(Math.max(body.scrollHeight, body.offsetHeight, docEl.offsetHeight));
    if (h > 0 && Math.abs(h - lastHeight) > 1) {
      lastHeight = h;
      parent.postMessage({ type: 'grove-widget-height', id: id, height: h }, '*');
    }
  }
  window.addEventListener('load', report);
  window.addEventListener('resize', report);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(report).observe(document.documentElement);
  }
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(report).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true
    });
  }
  setTimeout(report, 30);
  setTimeout(report, 150);
  setTimeout(report, 400);
})();
</script>`;

  const headInjection = `<style data-grove-theme>${themeCss}</style>`;

  if (/<html[\s>]/i.test(rawHtml)) {
    let doc = rawHtml;
    // Ensure html tag has the light/dark class
    doc = doc.replace(/<html([^>]*)>/i, (_full, attrs: string) => {
      if (/class\s*=/i.test(attrs)) {
        return `<html${attrs}>`;
      }
      return `<html class="${themeClass}"${attrs}>`;
    });
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${headInjection}\n</head>`);
    } else {
      doc = doc.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${headInjection}</head>`);
    }
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${resizeScript}\n</body>`);
    } else {
      doc = `${doc}\n${resizeScript}`;
    }
    return doc;
  }

  // HTML fragment — wrap in a clean boilerplate with Tailwind + Grove theme tokens
  return `<!DOCTYPE html>
<html class="${themeClass}">
<head>
  <meta charset="UTF-8" />
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  ${headInjection}
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-3">
${rawHtml}
${resizeScript}
</body>
</html>`;
}

export function GenerativeWidgetEmbed({
  src,
  inlineHtml,
  title,
  isDark,
}: {
  src?: string;
  inlineHtml?: string;
  title?: string;
  isDark: boolean;
}) {
  const { t } = useI18n();
  const embedId = useId();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loadedHtml, setLoadedHtml] = useState<string | null>(inlineHtml ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [iframeHeight, setIframeHeight] = useState(260);

  const filePath = useMemo(() => (src ? resolveWidgetFilePath(src) : ''), [src]);

  const displayLabel = useMemo(() => {
    if (title) return title;
    if (filePath) {
      const base = filePath.split('/').pop() ?? filePath;
      return base.replace(/\.html?$/i, '');
    }
    return 'Interactive Widget';
  }, [title, filePath]);

  const loadFromFile = useCallback(async () => {
    if (inlineHtml !== undefined) {
      setLoadedHtml(inlineHtml);
      setLoadError(null);
      return;
    }
    if (!filePath) return;

    try {
      let pathToRead = filePath;
      if (pathToRead.startsWith('~/')) {
        const home = await window.grove?.getHome?.().catch(() => '');
        if (home) pathToRead = `${home}/${pathToRead.slice(2)}`;
      }
      const res = await window.grove?.anansi?.readFile?.(pathToRead);
      if (res?.ok && typeof res.content === 'string') {
        setLoadedHtml(res.content);
        setLoadError(null);
      } else {
        setLoadError(res?.error || `Impossible de charger le widget (${pathToRead})`);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [filePath, inlineHtml]);

  useEffect(() => {
    void loadFromFile();
  }, [loadFromFile, reloadKey]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string; height?: number } | null;
      if (!data || data.type !== 'grove-widget-height' || data.id !== embedId) return;
      if (typeof data.height === 'number' && Number.isFinite(data.height)) {
        setIframeHeight(Math.max(80, Math.min(520, Math.ceil(data.height))));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [embedId]);

  const srcDoc = useMemo(() => {
    if (!loadedHtml) return '';
    return buildWidgetSrcDoc(loadedHtml, isDark, embedId);
  }, [loadedHtml, isDark, embedId]);

  const handleCopy = () => {
    if (!loadedHtml) return;
    navigator.clipboard?.writeText(loadedHtml);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3.5 rounded-xl border border-border bg-card/60 overflow-hidden shadow-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/50 border-b border-border text-xs select-none">
        <div className="flex items-center gap-1.5 text-foreground font-medium truncate">
          <Sparkles size={12} className="text-muted-foreground shrink-0" />
          <span className="truncate">{displayLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'preview' ? 'code' : 'preview'))}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer bg-transparent border-none"
            title={
              viewMode === 'preview'
                ? t('ui.widget.viewHtmlCode')
                : t('ui.widget.viewInteractivePreview')
            }
          >
            {viewMode === 'preview' ? <Code2 size={12} /> : <Eye size={12} />}
            <span>{viewMode === 'preview' ? t('ui.code') : t('ui.preview')}</span>
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex items-center p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer bg-transparent border-none"
            title={t('ui.widget.reloadWidget')}
            aria-label={t('ui.widget.reloadWidget')}
          >
            <RotateCw size={12} />
          </button>
          {loadedHtml && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer bg-transparent border-none"
              title="Copier le code HTML"
              aria-label="Copier le code HTML"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
            </button>
          )}
        </div>
      </div>

      {loadError ? (
        <div className="p-3 text-xs text-destructive bg-destructive/5 font-mono">{loadError}</div>
      ) : !loadedHtml ? (
        <div className="p-4 text-xs text-muted-foreground">Chargement du rendu interactif…</div>
      ) : viewMode === 'code' ? (
        <pre className="p-3 text-xs font-mono text-muted-foreground overflow-x-auto max-h-96 m-0 bg-background/50">
          {loadedHtml}
        </pre>
      ) : (
        <iframe
          key={`${embedId}-${reloadKey}`}
          ref={iframeRef}
          title={displayLabel}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          style={{
            width: '100%',
            height: `${iframeHeight}px`,
            border: 'none',
            display: 'block',
            background: 'transparent',
          }}
        />
      )}
    </div>
  );
}
