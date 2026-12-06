import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { cursorPosition, getCurrentWindow } from '@tauri-apps/api/window';
import type { LauncherStatus } from '../lib/launcherStatus';
import type { Mode } from '../types';
import { SphereAvatar, type SphereAvatarHandle } from './SphereAvatar';

/* ────────────────────────────────────────────────────────────────────────────
 * GroveAgentAvatar — compatibility shell around the sphere engine.
 *
 * The face itself (eyes painted on the sphere, springs, blinks, saccades and
 * the « shrink → look → jump » sequence) now lives in `SphereAvatar`. This
 * component keeps the public API the rest of the app already uses (status
 * rings, ?/! badge, expressions, poke streak, forced gaze) and maps it onto
 * the new engine.
 * ──────────────────────────────────────────────────────────────────────────── */

import { normalizeAgentAvatarColor } from '../lib/agentAvatar';

/**
 * Interrupteur global de l'avatar animé (désactivé pour éviter le polling IPC
 * curseur 20 Hz et la boucle rAF SVG 60–120 Hz sur la fenêtre transparente).
 */
export const AVATAR_ENABLED = false;

export type AvatarExpression =
  | 'normal'
  | 'wink'
  | 'dizzy'
  | 'surprised'
  | 'happy'
  | 'sad'
  | 'sleepy'
  | 'love'
  | 'curious'
  | 'shy'
  | 'drop-hover';

export interface GroveAgentAvatarProps {
  /** Avatar size in pixels (width and height). Defaults to 16. */
  size?: number;
  /** Current launcher or agent status. */
  status?: LauncherStatus;
  /** Whether animations are enabled. */
  animate?: boolean;
  /** Whether an urgent notification is active (triggers alert ring). */
  urgent?: boolean;
  /** Custom CSS class name. */
  className?: string;
  /**
   * Idle animations: wandering gaze and spontaneous blinking. On by default;
   * turn it off to keep the face fixed while still allowing reactions.
   */
  idle?: boolean;
  /**
   * Reaction animations: eyes following the cursor (global Tauri polling and
   * local pointer fallback), forced gaze, the shake easter egg, poke
   * celebrations and the !/? status badge. Opt-in: enable it where the avatar
   * stands alone (launcher), leave it off inside dense surfaces such as the
   * message extension. Defaults to false.
   */
  reactions?: boolean;
  /** Invert colors: white sphere with dark eyes for dark backgrounds. Defaults to true. */
  inverted?: boolean;
  /**
   * Optional sphere color (e.g. the active agent's `avatarColor`). When set it
   * takes precedence over `inverted`, and the eyes automatically switch to a
   * contrasting color.
   */
  color?: string;
  /** Kept for API compatibility — the sphere engine has no squint state. */
  hovered?: boolean;
  /** Whether the agent is currently in 'ask' / questioning mode. */
  asking?: boolean;
  /** Whether the agent is actively responding / generating / working. */
  responding?: boolean;
  /** Current launcher search or AI mode (e.g. 'ai', 'default'). */
  mode?: Mode | string;
  /** Expression override */
  expression?: AvatarExpression;
  /** Forced gaze in legacy face-offset space (e.g. { x: 22, y: -2 } towards badge, { x: 0, y: 16 } towards input) */
  forcedGaze?: { x: number; y: number } | null;
  /** Callback on direct poke / click with streak count */
  onPoke?: (streak: number) => void;
  /** Click handler */
  onClick?: (e: ReactMouseEvent) => void;
  /** Right-click context menu handler */
  onContextMenu?: (e: ReactMouseEvent) => void;
  /** Whether a dragged file/item is hovering directly over the avatar */
  isDropTarget?: boolean;
}

// ── Legacy gaze units → normalized sphere gaze ──────────────────────────────
// `forcedGaze` used to be expressed in the same units as the old face offset
// (≈22px horizontally, 20px vertically inside the 100×100 viewBox). The sphere
// engine expects [-1, 1], so convert at the boundary and keep every call site
// untouched.
const LEGACY_GAZE_SPAN_X = 22;
const LEGACY_GAZE_SPAN_Y = 20;
const IDLE_BEFORE_SACCADES_MS = 3000;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function normalizeGaze(gaze: { x: number; y: number }) {
  return {
    x: clamp(gaze.x / LEGACY_GAZE_SPAN_X, -1, 1),
    y: clamp(gaze.y / LEGACY_GAZE_SPAN_Y, -1, 1),
  };
}

/**
 * Which sphere face an extended expression maps to. The new engine ships with
 * two faces (idle capsules and happy arcs); the other expressions keep their
 * app-level behaviour through the wrapper below (dizzy wobble, wink blink,
 * status badge) but use the closest available face.
 */
function toSphereExpression(expression: AvatarExpression): 'normal' | 'happy' {
  switch (expression) {
    case 'happy':
    case 'love':
    case 'shy':
      return 'happy';
    default:
      return 'normal';
  }
}

export function GroveAgentAvatar({
  size = 16,
  status = 'idle',
  animate = true,
  urgent = false,
  className = '',
  idle = true,
  reactions = false,
  inverted = true,
  color,
  asking,
  responding,
  mode,
  expression,
  forcedGaze,
  onPoke,
  onClick,
  onContextMenu,
  isDropTarget = false,
}: GroveAgentAvatarProps) {
  const sphereRef = useRef<SphereAvatarHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [internalExpression, setInternalExpression] = useState<AvatarExpression | null>(null);

  // Global (Tauri IPC) gaze, normalized once for the sphere engine. The object
  // is mutated in place by the poller and only handed to the engine while the
  // cursor actually moved recently — `gazeActive` flips rarely, so tracking
  // the OS cursor never re-renders this component at 20Hz.
  const gazeRef = useRef({ x: 0, y: 0 });
  const [gazeActive, setGazeActive] = useState(false);
  const lastMoveRef = useRef(0);
  const prevCursorRef = useRef<{ x: number; y: number } | null>(null);

  // Mouse shake tracking refs (easter egg: shake the cursor next to the avatar)
  const shakeHistoryRef = useRef<{ time: number; x: number }[]>([]);
  const shakeCountRef = useRef<number>(0);
  const lastShakeDirRef = useRef<number>(0);
  const exprTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Poke streak tracking
  const pokeStreakRef = useRef<{ count: number; lastTime: number }>({ count: 0, lastTime: 0 });

  // Cleanup pending timeouts on unmount
  useEffect(() => {
    return () => {
      if (exprTimeoutRef.current) clearTimeout(exprTimeoutRef.current);
    };
  }, []);

  // Active expression resolution
  const effectiveExpression: AvatarExpression = isDropTarget
    ? 'drop-hover'
    : expression && expression !== 'normal'
      ? expression
      : (internalExpression ?? 'normal');

  const triggerExpression = useCallback((expr: AvatarExpression, durationMs: number) => {
    setInternalExpression(expr);
    if (exprTimeoutRef.current) clearTimeout(exprTimeoutRef.current);
    exprTimeoutRef.current = setTimeout(() => {
      setInternalExpression(null);
      // Double blink of relief after a dizzy spell
      if (expr === 'dizzy') {
        sphereRef.current?.blink();
        window.setTimeout(() => sphereRef.current?.blink(), 260);
      }
    }, durationMs);
  }, []);

  // A wink is a one-shot gesture: use the engine's blink rather than a face
  // change, which keeps the eyes on the sphere.
  useEffect(() => {
    if (effectiveExpression === 'wink') sphereRef.current?.blink();
  }, [effectiveExpression]);

  // ── Global cursor tracking (Tauri IPC) ──────────────────────────────────────
  // The launcher sits on the notch while the cursor usually lives outside its
  // window, so local pointer events are not enough. Same ~20Hz poll as before;
  // static window geometry is resolved once and cached.
  useEffect(() => {
    if (!AVATAR_ENABLED || !animate || !reactions || forcedGaze) return;

    let cancelled = false;
    const win = getCurrentWindow();
    const POLL_INTERVAL_MS = 50;

    let outerPos: { x: number; y: number } | null = null;
    let scaleFactor: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const resolveStaticGeometry = async () => {
      try {
        const [pos, factor] = await Promise.all([win.outerPosition(), win.scaleFactor()]);
        outerPos = pos;
        scaleFactor = factor;
      } catch {
        // Fallback for non-Tauri / web preview environments
      }
    };

    const pollCursor = async () => {
      if (cancelled) return;
      try {
        if (outerPos === null || scaleFactor === null) await resolveStaticGeometry();
        if (outerPos !== null && scaleFactor !== null) {
          const screenCursor = await cursorPosition();
          const logicalCursorX = screenCursor.x / scaleFactor;
          const logicalCursorY = screenCursor.y / scaleFactor;

          const prev = prevCursorRef.current;
          if (!prev) {
            prevCursorRef.current = { x: logicalCursorX, y: logicalCursorY };
          } else if (Math.hypot(logicalCursorX - prev.x, logicalCursorY - prev.y) > 2) {
            lastMoveRef.current = Date.now();
            prevCursorRef.current = { x: logicalCursorX, y: logicalCursorY };
          }

          if (containerRef.current) {
            const logicalWinX = outerPos.x / scaleFactor;
            const logicalWinY = outerPos.y / scaleFactor;
            const rect = containerRef.current.getBoundingClientRect();
            const avatarCenterX = logicalWinX + rect.left + rect.width / 2;
            const avatarCenterY = logicalWinY + rect.top + rect.height / 2;

            const deltaX = logicalCursorX - avatarCenterX;
            const deltaY = logicalCursorY - avatarCenterY;
            const dist = Math.hypot(deltaX, deltaY);

            if (dist > 2) {
              const factor = Math.min(1, Math.max(0.1, dist / 300));
              gazeRef.current.x = (deltaX / dist) * factor;
              // Slightly flatter vertically, like the legacy face offsets.
              gazeRef.current.y = (deltaY / dist) * factor * 0.9;
            }
          }

          if (!cancelled) {
            setGazeActive(Date.now() - lastMoveRef.current < IDLE_BEFORE_SACCADES_MS);
          }
        }
      } catch {
        // Fallback for non-Tauri / web preview environments
      }

      scheduleNext();
    };

    const scheduleNext = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void pollCursor(), POLL_INTERVAL_MS);
    };

    void resolveStaticGeometry();
    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [animate, reactions, forcedGaze]);

  // ── Mouse shake detection (easter egg) ──────────────────────────────────────
  useEffect(() => {
    if (!AVATAR_ENABLED || !animate || !reactions) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const avatarCenterX = rect.left + rect.width / 2;
      const avatarCenterY = rect.top + rect.height / 2;
      const dist = Math.hypot(e.clientX - avatarCenterX, e.clientY - avatarCenterY);

      if (dist < 120) {
        const now = Date.now();
        const history = shakeHistoryRef.current;
        const prev = history[history.length - 1];
        if (prev) {
          const dx = e.clientX - prev.x;
          const dt = now - prev.time;
          if (Math.abs(dx) > 3 && dt > 0) {
            const dir = dx > 0 ? 1 : -1;
            if (dir !== lastShakeDirRef.current && lastShakeDirRef.current !== 0) {
              shakeCountRef.current += 1;
              if (shakeCountRef.current >= 4) {
                triggerExpression('dizzy', 2200);
                shakeCountRef.current = 0;
              }
            }
            lastShakeDirRef.current = dir;
          }
        }
        history.push({ time: now, x: e.clientX });
        shakeHistoryRef.current = history.filter((item) => now - item.time < 500);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleWindowMouseMove);
  }, [animate, reactions, triggerExpression]);

  // ── Poking (repeated clicks on the avatar) ──────────────────────────────────
  const handleAvatarClick = (e: ReactMouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    const diff = now - pokeStreakRef.current.lastTime;
    const streak = diff < 600 ? pokeStreakRef.current.count + 1 : 1;
    pokeStreakRef.current = { count: streak, lastTime: now };

    // First poke: a small blink. Keep poking: the full « shrink → look → jump »
    // celebration sequence. Both belong to the reaction family.
    if (reactions) {
      if (streak === 1) sphereRef.current?.blink();
      else sphereRef.current?.playSequence();
    }

    onPoke?.(streak);
    onClick?.(e);
  };

  // ── Derived values ──────────────────────────────────────────────────────────
  const isError = status === 'error';
  const isAlert = urgent || isError || status === 'approval';
  const isWaiting = status === 'waiting';
  const isResponding = Boolean(responding || status === 'working');
  const isAsking = Boolean(
    !isResponding &&
    !isAlert &&
    (asking !== undefined ? asking : mode === 'ai' || mode === 'ask' || isWaiting)
  );
  const badgeGlyph = isResponding || isAlert ? '!' : isAsking || isWaiting ? '?' : null;
  // The badge is a reaction: without reactions the sphere stays quiet even if
  // the status would otherwise call for a ? or !.
  const showBadge = Boolean(reactions && badgeGlyph);

  const isDizzy = effectiveExpression === 'dizzy';
  const sphereExpression = toSphereExpression(effectiveExpression);

  // External gaze wins; otherwise the IPC poll drives the face while the
  // cursor is moving, and the engine falls back to idle saccades on its own.
  // Everything here is a reaction, so nothing drives the gaze without it.
  const sphereGaze =
    !animate || !reactions
      ? null
      : forcedGaze
        ? normalizeGaze(forcedGaze)
        : gazeActive
          ? gazeRef.current
          : null;

  if (!AVATAR_ENABLED) {
    const dotColor =
      isError || urgent
        ? 'var(--launcher-status-danger, #ef4444)'
        : status === 'working'
          ? 'var(--launcher-status-info, #38bdf8)'
          : (normalizeAgentAvatarColor(color) ??
            (inverted ? 'rgba(255, 255, 255, 0.85)' : 'rgba(24, 24, 27, 0.85)'));
    const dotSize = Math.max(6, Math.round(size * 0.45));
    return (
      <div
        ref={containerRef}
        onClick={onClick}
        onContextMenu={onContextMenu}
        className={`relative inline-flex items-center justify-center select-none ${className}`}
        style={{
          width: size,
          height: size,
          flexShrink: 0,
          cursor: onClick || onContextMenu ? 'pointer' : undefined,
        }}
      >
        <span
          aria-hidden
          style={{
            width: dotSize,
            height: dotSize,
            borderRadius: '9999px',
            backgroundColor: dotColor,
            boxShadow: isDropTarget
              ? '0 0 0 2px var(--launcher-status-info, #38bdf8)'
              : undefined,
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onClick={handleAvatarClick}
      onContextMenu={onContextMenu}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        overflow: 'visible',
        cursor: 'pointer',
        transform: isDropTarget ? 'scale(1.22)' : undefined,
        transition: 'transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1)',
      }}
    >
      {/* Drop Target aura indicator */}
      {isDropTarget && (
        <span
          aria-hidden
          className="absolute -inset-1 rounded-full pointer-events-none animate-pulse"
          style={{
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.5) 0%, rgba(56, 189, 248, 0) 75%)',
            zIndex: 0,
          }}
        />
      )}

      {/* Urgent / Alert ring / Working pulse */}
      {urgent || isError ? (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full animate-ping pointer-events-none"
          style={{
            background: 'var(--launcher-status-danger, #ef4444)',
            opacity: 0.75,
            zIndex: 0,
          }}
        />
      ) : status === 'working' && animate ? (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full animate-ping pointer-events-none"
          style={{
            background: 'var(--launcher-status-info, #38bdf8)',
            opacity: 0.65,
            zIndex: 0,
          }}
        />
      ) : null}

      {/* The sphere itself. The dizzy easter egg wobbles the whole body. */}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'inline-flex',
          animation: isDizzy && animate ? 'grove-avatar-dizzy-wobble 0.25s infinite' : undefined,
          transformOrigin: '50% 50%',
        }}
      >
        <SphereAvatar
          ref={sphereRef}
          size={size}
          inverted={inverted}
          color={color}
          expression={sphereExpression}
          idle={idle}
          reactions={reactions}
          forcedGaze={sphereGaze}
          animate={animate}
        />
      </div>

      {/* Asking (?) or Responding (!) badge on top-right. Kept as an overlay so
          the sphere component stays purely about the face. */}
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'visible',
          pointerEvents: 'none',
          zIndex: 2,
        }}
      >
        <defs>
          <style>{`
            @keyframes grove-avatar-question-bob {
              0%, 100% {
                transform: translate(88px, 10px) rotate(12deg);
              }
              50% {
                transform: translate(89px, 6px) rotate(16deg);
              }
            }
            @keyframes grove-avatar-exclamation-pulse {
              0%, 100% {
                transform: translate(88px, 10px) rotate(8deg) scale(1);
              }
              50% {
                transform: translate(88px, 6px) rotate(12deg) scale(1.15);
              }
            }
            @keyframes grove-avatar-dizzy-wobble {
              0%, 100% { transform: translate(0, 0) rotate(0deg); }
              25% { transform: translate(-2px, 1.5px) rotate(-3.5deg); }
              50% { transform: translate(2px, -1.5px) rotate(3.5deg); }
              75% { transform: translate(-1.5px, -1.5px) rotate(-2deg); }
            }
          `}</style>
        </defs>
        <g
          style={{
            opacity: showBadge ? 1 : 0,
            transformOrigin: '88px 10px',
            transform: showBadge
              ? animate
                ? undefined
                : 'translate(88px, 10px) rotate(10deg) scale(1)'
              : 'translate(80px, 20px) rotate(-10deg) scale(0)',
            animation:
              showBadge && animate
                ? isResponding || isAlert
                  ? 'grove-avatar-exclamation-pulse 1.4s ease-in-out infinite'
                  : 'grove-avatar-question-bob 2.6s ease-in-out infinite'
                : 'none',
            transition: 'opacity 220ms ease-out, transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)',
            pointerEvents: 'none',
          }}
        >
          <text
            x="0"
            y="0"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="42"
            fontWeight="900"
            fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', system-ui, sans-serif"
            fill={inverted ? '#FFFFFF' : '#000000'}
            stroke={inverted ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.85)'}
            strokeWidth="4.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{
              userSelect: 'none',
              filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.45))',
            }}
          >
            {badgeGlyph || '?'}
          </text>
        </g>
      </svg>
    </div>
  );
}
