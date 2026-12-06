import { forwardRef, useEffect, useId, useImperativeHandle, useRef, type MouseEvent } from 'react';
import { normalizeAgentAvatarColor } from '../lib/agentAvatar';

/* ────────────────────────────────────────────────────────────────────────────
 * Avatar sphérique : yeux peints sur la sphère (projection 3D), ressorts,
 * clignement, saccades, séquence « rétrécit → regarde → saute de joie ».
 * Tout est mis à jour en DOM via RAF (refs), pas via le state React.
 * ──────────────────────────────────────────────────────────────────────────── */

// ── Réglages du design ──────────────────────────────────────────────────────
const R = 47; // rayon de la sphère (viewBox 100×100)
const EYE_W = 11; // largeur d'un œil
const EYE_H = 25; // hauteur d'un œil
const EYE_DOT = 9; // taille en mode « point »
const EYE_SPACING = 13.6; // écart du centre de chaque œil à l'axe (en unités SVG)
const BLINK_H = 2.6; // hauteur d'un œil clignant
const YAW_MAX = 0.7; // rotation horizontale max du visage (rad, ~40°)
const PITCH_MAX = 0.4; // rotation verticale max (rad, ~23°)
const EYE_LIGHT = '#FFFFFF';
const EYE_DARK = '#1A1A1A'; // gris très sombre, pas du noir pur

// Points de fixation au repos (normalisés [-1, 1], réduits de moitié à l'usage)
const GAZE_SPOTS = [
  { x: 0, y: 0, w: 5 },
  { x: -1, y: -0.2, w: 2 },
  { x: 1, y: -0.2, w: 2 },
  { x: 0.2, y: -1, w: 2 },
  { x: 0, y: 0.65, w: 1 },
  { x: -0.75, y: -0.8, w: 1 },
  { x: 0.75, y: -0.8, w: 1 },
];

// ── Utilitaires ─────────────────────────────────────────────────────────────
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Spring = { x: number; v: number; t: number };
const spring = (x = 0): Spring => ({ x, v: 0, t: x });
function stepSpring(s: Spring, dt: number, k: number, c: number) {
  const n = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (-k * (s.x - s.t) - c * s.v) * h;
    s.x += s.v * h;
  }
}

function pickSpot() {
  let t = GAZE_SPOTS.reduce((a, s) => a + s.w, 0) * Math.random();
  for (const s of GAZE_SPOTS) if ((t -= s.w) <= 0) return s;
  return GAZE_SPOTS[0];
}

type Pt = [number, number];

/**
 * Projette un point local (x, y) du plan tangent à l'œil sur la sphère,
 * puis applique la rotation du visage (yaw puis pitch) et renvoie le point 2D.
 * `side` = -1 (œil gauche) ou +1 (œil droit).
 */
function makeProjector(side: -1 | 1, yaw: number, pitch: number) {
  const a = side * Math.asin(EYE_SPACING / R);
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const cY = Math.cos(yaw),
    sY = Math.sin(yaw);
  const cP = Math.cos(pitch),
    sP = Math.sin(pitch);
  return (x: number, y: number): Pt => {
    const rho = Math.hypot(x, y);
    let vx = sa,
      vy = 0,
      vz = ca;
    if (rho > 1e-6) {
      const f = rho / R,
        cf = Math.cos(f),
        sf = Math.sin(f);
      vx = sa * cf + ((x * ca) / rho) * sf;
      vy = (y / rho) * sf;
      vz = ca * cf + ((-x * sa) / rho) * sf;
    }
    const X = vx * cY + vz * sY;
    const Z = -vx * sY + vz * cY;
    const Y = vy * cP - Z * sP;
    return [50 + R * X, 50 + R * Y];
  };
}

const toPath = (pts: Pt[], close: boolean) =>
  'M' + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('L') + (close ? 'Z' : '');

/** Contour d'une capsule (largeur w, hauteur h) projeté sur la sphère */
export function capsulePath(proj: (x: number, y: number) => Pt, w: number, h: number) {
  const r = w / 2,
    ry = Math.min(r, h / 2),
    hc = h / 2 - ry,
    N = 14,
    pts: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (Math.PI * i) / N;
    pts.push(proj(r * Math.cos(t), -hc - ry * Math.sin(t)));
  }
  for (let i = 0; i <= N; i++) {
    const t = (Math.PI * i) / N;
    pts.push(proj(-r * Math.cos(t), hc + ry * Math.sin(t)));
  }
  return toPath(pts, true);
}

/** Arc « ^ » (œil content), incliné vers l'extérieur, projeté sur la sphère */
export function arcPath(proj: (x: number, y: number) => Pt, side: -1 | 1, scale = 1) {
  const tilt = side * 0.21,
    ct = Math.cos(tilt),
    st = Math.sin(tilt),
    pts: Pt[] = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const x = (-5 + 10 * u) * scale;
    const y = (2.5 * (1 - u) * (1 - u) + 2.5 * u * u - 8 * u * (1 - u)) * scale;
    pts.push(proj(x * ct - y * st, x * st + y * ct));
  }
  return toPath(pts, false);
}

// ── Composant ───────────────────────────────────────────────────────────────
export interface SphereAvatarProps {
  size?: number;
  inverted?: boolean; // true = sphère blanche / yeux sombres
  color?: string; // couleur de la sphère (prime sur `inverted`), ex. couleur d'avatar d'un agent
  expression?: 'normal' | 'happy'; // à étendre avec tes autres expressions
  idle?: boolean; // animations de repos : regard qui vagabonde + clignements (défaut : true)
  reactions?: boolean; // animations de réaction : suivi du curseur (pointermove), opt-in (défaut : false)
  forcedGaze?: { x: number; y: number } | null; // [-1, 1]; si ta source de curseur est externe (IPC)
  animate?: boolean;
  className?: string;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
}

export interface SphereAvatarHandle {
  playSequence: () => void;
  blink: () => void;
}

export const SphereAvatar = forwardRef<SphereAvatarHandle, SphereAvatarProps>(function SphereAvatar(
  {
    size = 30,
    inverted = true,
    color,
    expression = 'normal',
    idle = true,
    reactions = false,
    forcedGaze = null,
    animate = true,
    className,
    onClick,
  },
  ref
) {
  const clipId = 'sph' + useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const capRefs = useRef<(SVGPathElement | null)[]>([null, null]);
  const arcRefs = useRef<(SVGPathElement | null)[]>([null, null]);

  const propsRef = useRef({ expression, forcedGaze, idle, reactions, animate, size });
  propsRef.current = { expression, forcedGaze, idle, reactions, animate, size };

  const st = useRef({
    gx: [spring(), spring()],
    gy: [spring(), spring()],
    scale: spring(1),
    lift: spring(),
    squash: spring(),
    dot: spring(),
    happy: spring(),
    blink: spring(),
    seqGaze: null as { x: number; y: number } | null,
    seqHappy: null as number | null,
    running: false,
    timers: [] as number[],
    spot: GAZE_SPOTS[0],
    nextSpot: 0,
    nextBlink: 1500 + Math.random() * 2500,
    ptr: { x: 0, y: 0, last: -1e9 },
  }).current;

  const doBlink = () => {
    st.blink.t = 1;
    st.timers.push(
      window.setTimeout(() => {
        st.blink.t = 0;
      }, 90)
    );
  };

  useImperativeHandle(ref, () => ({
    blink: doBlink,
    playSequence() {
      if (st.running) return;
      st.running = true;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const T = (ms: number, fn: () => void) => st.timers.push(window.setTimeout(fn, ms));
      T(0, doBlink);
      T(350, () => {
        if (!reduced) {
          st.scale.t = 0.68;
          st.dot.t = 1;
        }
        st.seqGaze = { x: -0.82, y: -0.89 };
      });
      T(1000, () => {
        st.seqGaze = { x: 0.82, y: -0.67 };
      });
      T(1650, () => {
        if (!reduced) {
          st.scale.t = 1.06;
          st.dot.t = 0;
        }
        st.seqGaze = { x: 0, y: 0 };
      });
      T(1900, () => {
        st.scale.t = 1;
        st.seqHappy = 1;
        if (!reduced) st.squash.t = 0.12;
      });
      T(2150, () => {
        if (!reduced) {
          st.squash.t = -0.1;
          st.lift.t = -4;
        }
      });
      T(2650, () => {
        st.squash.t = 0;
        st.lift.t = 0;
      });
      T(3500, () => {
        st.seqHappy = null;
        st.seqGaze = null;
        st.running = false;
      });
    },
  }));

  // Curseur (réaction)
  useEffect(() => {
    if (!reactions) return;
    const onMove = (e: PointerEvent) => {
      st.ptr.x = e.clientX;
      st.ptr.y = e.clientY;
      st.ptr.last = performance.now();
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [reactions, st]);

  // Boucle d'animation
  useEffect(() => {
    let raf = 0,
      prev = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - prev) / 1000);
      prev = now;
      const p = propsRef.current;

      // Cible du regard, normalisée [-1, 1]
      let tx = 0,
        ty = 0;
      const fg = st.seqGaze ?? p.forcedGaze;
      if (fg) {
        tx = fg.x;
        ty = fg.y;
      } else if (p.reactions && now - st.ptr.last < 4000 && containerRef.current) {
        const r = containerRef.current.getBoundingClientRect();
        const dx = st.ptr.x - (r.left + r.width / 2);
        const dy = st.ptr.y - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1,
          m = clamp(d / 160, 0, 1);
        tx = (dx / d) * m;
        ty = (dy / d) * m * 0.8;
      } else if (p.idle) {
        if (now > st.nextSpot) {
          st.spot = pickSpot();
          st.nextSpot = now + 1200 + Math.random() * 2200;
        }
        tx = st.spot.x * 0.5;
        ty = st.spot.y * 0.5;
      }

      for (let i = 0; i < 2; i++) {
        const k = i === 1 ? 140 * 0.85 : 140; // l'œil droit suit un peu plus lentement
        st.gx[i].t = tx;
        st.gy[i].t = ty;
        stepSpring(st.gx[i], dt, k, 16);
        stepSpring(st.gy[i], dt, k, 16);
      }
      st.happy.t = st.seqHappy ?? (p.expression === 'happy' ? 1 : 0);
      stepSpring(st.scale, dt, 200, 11);
      stepSpring(st.lift, dt, 180, 14);
      stepSpring(st.squash, dt, 260, 12);
      stepSpring(st.dot, dt, 220, 22);
      stepSpring(st.happy, dt, 180, 22);
      stepSpring(st.blink, dt, 900, 55);

      if (p.idle && now > st.nextBlink) {
        doBlink();
        if (Math.random() < 0.15) st.timers.push(window.setTimeout(doBlink, 220));
        st.nextBlink = now + 2500 + Math.random() * 3500;
      }

      // Corps : échelle + écrasement (volume conservé) + saut
      const S = st.scale.x,
        SQ = st.squash.x;
      bodyRef.current?.setAttribute(
        'transform',
        `translate(50 ${50 + st.lift.x}) scale(${S * (1 + SQ)} ${S / (1 + SQ)}) translate(-50 -50)`
      );

      // Yeux
      const eyeScale = p.size < 24 ? 1.25 : 1; // lisibilité en petit
      const happy = clamp(st.happy.x, 0, 1);
      ([-1, 1] as const).forEach((side, i) => {
        const yaw = st.gx[i].x * YAW_MAX;
        const pitch = -st.gy[i].x * PITCH_MAX + 0.2 * happy;
        const proj = makeProjector(side, yaw, pitch);
        const w = lerp(EYE_W, EYE_DOT, st.dot.x) * eyeScale;
        const h = lerp(lerp(EYE_H * eyeScale, EYE_DOT * eyeScale, st.dot.x), BLINK_H, st.blink.x);
        capRefs.current[i]?.setAttribute('d', capsulePath(proj, w, h));
        capRefs.current[i]?.setAttribute('opacity', String(1 - happy));
        arcRefs.current[i]?.setAttribute('d', arcPath(proj, side, eyeScale));
        arcRefs.current[i]?.setAttribute('opacity', String(happy));
      });

      if (animate) raf = requestAnimationFrame(frame);
    };

    if (animate) raf = requestAnimationFrame(frame);
    else frame(prev); // un seul rendu statique (pas de boucle)
    return () => cancelAnimationFrame(raf);
  }, [animate, st]);

  useEffect(() => () => st.timers.forEach(clearTimeout), [st]);

  const normalizedColor = normalizeAgentAvatarColor(color);
  const bodyColor = normalizedColor ?? (inverted ? '#FFFFFF' : '#000000');
  // The eyes stay dark even when the sphere takes an agent color.
  const useDarkEyes = Boolean(normalizedColor) || inverted;
  const eyeColor = useDarkEyes ? EYE_DARK : EYE_LIGHT;
  const strokeColor = useDarkEyes ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.16)';

  return (
    <div
      ref={containerRef}
      onClick={onClick}
      className={`relative inline-flex items-center justify-center select-none ${className ?? ''}`}
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        overflow: 'visible',
        cursor: 'pointer',
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        style={{ overflow: 'visible', display: 'block' }}
        aria-hidden
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="50" cy="50" r={R} />
          </clipPath>
        </defs>
        <g ref={bodyRef}>
          <circle cx="50" cy="50" r={R} fill={bodyColor} stroke={strokeColor} strokeWidth="2" />
          <g clipPath={`url(#${clipId})`}>
            {[0, 1].map((i) => (
              <g key={i}>
                <path
                  ref={(el) => {
                    capRefs.current[i] = el;
                  }}
                  fill={eyeColor}
                />
                <path
                  ref={(el) => {
                    arcRefs.current[i] = el;
                  }}
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0"
                />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
});

export default SphereAvatar;

/* Usage :
 *   const ref = useRef<SphereAvatarHandle>(null);
 *   <SphereAvatar ref={ref} size={30} inverted onClick={() => ref.current?.playSequence()} />
 */
