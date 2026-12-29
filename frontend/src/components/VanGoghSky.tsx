import { useId } from "react";

/**
 * A small Starry Night painted in SVG: short impasto dabs blowing across a
 * night-blue sky, turning swirls, haloed stars, a crescent moon, and (for the
 * large size) a cypress and a village. Used as the background of the Magic
 * button and the what's new popup, which both point at Magicreader.
 *
 * It fills its parent (absolute, inset 0). The same file lives in bloghub so
 * the sibling sites match; keep the two copies in step.
 */

// seeded so the painting is identical on every render
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const INKS = ["#1f4e9c", "#2c5cac", "#3a6cc0", "#6fa8dc", "#a9c9e8", "#14306e", "#e9dfa8"];

type Dab = { d: string; ink: string; w: number; o: number };

function makeDabs(seed: number, count: number, w: number, h: number, scale: number): Dab[] {
  const r = seeded(seed);
  return Array.from({ length: count }, () => {
    const x = r() * (w + 20) - 10;
    const y = r() * h;
    const len = (14 + r() * 26) * scale;
    const wind = Math.sin(x / (46 * scale) + y / (30 * scale)) * 7 * scale;
    const ink = INKS[Math.floor(r() * INKS.length)];
    return {
      d: `M${x.toFixed(1)},${y.toFixed(1)} q${(len / 2).toFixed(1)},${(wind - 4 * scale).toFixed(1)} ${len.toFixed(1)},${(wind / 2).toFixed(1)}`,
      ink,
      w: (2.4 + r() * 2.6) * scale,
      o: ink === "#e9dfa8" ? 0.55 : 0.75 + r() * 0.25,
    };
  });
}

// computed once per size
const SMALL = makeDabs(7, 46, 160, 48, 0.55);
const LARGE = makeDabs(11, 300, 400, 560, 1.2);

function Vortex({ cx, cy, rings, step, speed, reverse }: { cx: number; cy: number; rings: number; step: number; speed: number; reverse?: boolean }) {
  return (
    <g
      className="vg-swirl"
      style={{ transformOrigin: `${cx}px ${cy}px`, animationDuration: `${speed}s`, animationDirection: reverse ? "reverse" : "normal" }}
    >
      {Array.from({ length: rings }, (_, i) => (
        <circle
          key={i}
          cx={cx}
          cy={cy}
          r={step * (1 + i)}
          fill="none"
          stroke={i % 3 === 0 ? "#e9dfa8" : i % 2 ? "#a9c9e8" : "#6fa8dc"}
          strokeOpacity={0.85 - i * 0.07}
          strokeWidth={Math.max(1, (step / 1.8) * (1 - i * 0.07))}
          strokeLinecap="round"
          strokeDasharray={`${step * (1.5 + i * 0.5)} ${step * (0.7 + i * 0.2)}`}
          strokeDashoffset={i * step}
        />
      ))}
    </g>
  );
}

function Star({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <g className="vg-twinkle" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${delay}s` }}>
      <circle cx={x} cy={y} r={s * 2.6} fill="#f4c430" opacity={0.16} />
      <circle cx={x} cy={y} r={s * 1.8} fill="none" stroke="#f4c430" strokeWidth={s * 0.3} strokeDasharray={`${s * 0.7} ${s * 0.5}`} opacity={0.6} />
      <circle cx={x} cy={y} r={s * 1.1} fill="none" stroke="#f8e27a" strokeWidth={s * 0.25} opacity={0.8} />
      <circle cx={x} cy={y} r={s * 0.55} fill="#fffbe6" />
    </g>
  );
}

function Moon({ x, y, s, night }: { x: number; y: number; s: number; night: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={s * 2.5} fill="#f4c430" opacity={0.18} />
      <circle cx={x} cy={y} r={s * 1.8} fill="none" stroke="#f4c430" strokeWidth={s * 0.2} strokeDasharray={`${s * 0.5} ${s * 0.33}`} opacity={0.55} />
      <circle cx={x} cy={y} r={s} fill="#ffe680" />
      <circle cx={x + s * 0.5} cy={y - s * 0.35} r={s * 0.92} fill={night} />
    </g>
  );
}

/** Painted night sky for a small pill such as the navbar's Magic button. */
export function VanGoghSkySmall() {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 160 48" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a1845" />
          <stop offset="1" stopColor="#1d4791" />
        </linearGradient>
        <filter id={`${id}-brush`} x="-5%" y="-20%" width="110%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06 0.14" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="2.5" />
        </filter>
      </defs>
      <rect width="160" height="48" fill={`url(#${id}-sky)`} />
      <g fill="none" strokeLinecap="round" filter={`url(#${id}-brush)`}>
        {SMALL.map((d, i) => (
          <path key={i} d={d.d} stroke={d.ink} strokeWidth={d.w} strokeOpacity={d.o * 0.85} />
        ))}
        <Vortex cx={58} cy={22} rings={4} step={3.2} speed={40} />
      </g>
      <Star x={18} y={14} s={2.6} delay={0} />
      <Star x={104} y={34} s={2} delay={1.4} />
      <Moon x={138} y={14} s={5} night="#0c1d52" />
      {/* a dark wash in the middle so the label reads */}
      <rect width="160" height="48" fill="#06102e" opacity={0.28} />
    </svg>
  );
}

/** Painted night sky for a full card such as the what's new popup (portrait). */
export function VanGoghSkyLarge() {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 400 600" preserveAspectRatio="xMidYMin slice" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a1845" />
          <stop offset="0.5" stopColor="#163a85" />
          <stop offset="1" stopColor="#0d2560" />
        </linearGradient>
        {/* a deep blue veil over the lower half so the text stays readable */}
        <linearGradient id={`${id}-veil`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#050c26" stopOpacity="0.1" />
          <stop offset="0.3" stopColor="#050c26" stopOpacity="0.45" />
          <stop offset="1" stopColor="#050c26" stopOpacity="0.8" />
        </linearGradient>
        <filter id={`${id}-brush`} x="-5%" y="-20%" width="110%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="2" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="4" />
        </filter>
        <filter id={`${id}-brush-strong`} x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.06" numOctaves="3" seed="8" />
          <feDisplacementMap in="SourceGraphic" scale="10" />
        </filter>
        {/* canvas grain over the whole painting */}
        <filter id={`${id}-grain`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 .6  0 0 0 0 .65  0 0 0 0 .8  0 0 0 .35 0" />
        </filter>
      </defs>

      <rect width="400" height="600" fill={`url(#${id}-sky)`} />

      <g fill="none" strokeLinecap="round" filter={`url(#${id}-brush)`}>
        {LARGE.map((d, i) => (
          <path key={i} d={d.d} stroke={d.ink} strokeWidth={d.w} strokeOpacity={d.o} />
        ))}
        <Vortex cx={190} cy={92} rings={8} step={7} speed={80} />
        <Vortex cx={300} cy={170} rings={5} step={6} speed={55} reverse />
      </g>

      <Star x={84} y={44} s={8} delay={0} />
      <Star x={130} y={150} s={5} delay={1.2} />
      <Star x={262} y={50} s={6} delay={2.1} />
      <Star x={370} y={250} s={5} delay={0.6} />
      <Star x={40} y={230} s={4.5} delay={1.7} />
      <Moon x={344} y={60} s={16} night="#0c1d52" />

      {/* hills and the village at the foot of the card */}
      <g filter={`url(#${id}-brush-strong)`}>
        <path d="M0,520 C70,500 140,516 210,502 C280,488 340,510 400,496 L400,600 L0,600Z" fill="#0b1a45" />
        <path d="M0,556 C110,538 220,566 400,546 L400,600 L0,600Z" fill="#050c24" />
        <path d="M220,512 l10,-10 10,10 v12 h-20z M246,515 l8,-8 8,8 v9 h-16z M268,510 l11,-11 11,11 v14 h-22z M262,500 l3,-30 3,30z" fill="#050c24" />
      </g>
      <g fill="#f4c430">
        {[[226, 515], [250, 517], [276, 514]].map(([x, y]) => (
          <rect key={x} x={x} y={y} width="4" height="4" rx="0.6" />
        ))}
      </g>

      {/* the cypress, a dark flame up the left edge */}
      <g filter={`url(#${id}-brush-strong)`}>
        <path d="M22,250 C12,310 4,380 8,440 C2,500 -4,560 -6,600 L56,600 C52,560 48,500 44,440 C50,380 36,310 22,250Z" fill="#06140f" />
      </g>
      <g fill="none" strokeLinecap="round" filter={`url(#${id}-brush)`}>
        {Array.from({ length: 10 }, (_, i) => {
          const y = 300 + i * 30;
          const s = i % 2 ? 1 : -1;
          return <path key={i} d={`M${12 - i * 0.6},${y + 18} C${24 + s * 12},${y + 4} ${24 - s * 8},${y - 10} ${30 + i * 0.5},${y - 20}`} stroke={i % 3 ? "#13291d" : "#24402b"} strokeWidth={4} />;
        })}
      </g>

      <rect width="400" height="600" fill={`url(#${id}-veil)`} />
      <rect width="400" height="600" filter={`url(#${id}-grain)`} opacity={0.5} />
    </svg>
  );
}
