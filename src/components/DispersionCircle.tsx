import { useId } from "react";
import { CIRCLE_SIZES, FAIRWAY_SIZES, MAX_FAIRWAY, MIN_FAIRWAY } from "@/lib/drills";
import { cn } from "@/lib/utils";

// Top-down target for scored blocks: a flag in the middle and a circle around
// it showing how close a ball has to finish to count as a hit. Drawn to scale,
// so 15 yds really is three times 5 yds.

const MAX_YDS = 15;

function Flag({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={size * 0.28} ry={size * 0.12} fill="#0b2a14" opacity={0.55} />
      <line x1={cx} y1={cy} x2={cx} y2={cy - size} stroke="currentColor" strokeWidth={size * 0.07} strokeLinecap="round" className="text-foreground" />
      <path d={`M ${cx} ${cy - size} L ${cx + size * 0.62} ${cy - size * 0.8} L ${cx} ${cy - size * 0.6} Z`} fill="#d64545" />
    </g>
  );
}

// The drawn target: turf, a flag and the circle that counts. `maxYds` is the
// radius the frame is drawn for; `rings` adds a dashed guide ring per size.
function TargetArt({ radius, yards, maxYds = MAX_YDS, rings, unit = "yds" }: { radius?: number; yards?: number; maxYds?: number; rings?: readonly number[]; unit?: "yds" | "ft" }) {
  const W = 300, H = 170, cx = W / 2, cy = H / 2;
  const maxR = 76; // px for maxYds
  const scale = radius ? Math.min(radius, maxYds) / maxYds : 0;
  const turf = `rr-turf-${useId().replace(/:/g, "")}`;
  return (
    <div className="overflow-hidden rounded-[14px] border border-border">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={radius ? `Circle of ${radius} ${unit === "ft" ? "feet" : "yards"} around the target` : "Target"}>
        <defs>
          <radialGradient id={turf} cx="50%" cy="50%" r="65%">
            <stop offset="0%" stopColor="#7cc48f" />
            <stop offset="100%" stopColor="#4c9a63" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill={`url(#${turf})`} />
        {/* Mowing stripes */}
        {Array.from({ length: 8 }, (_, i) => (
          <rect key={i} x={i * 40 - 10} y={0} width={20} height={H} fill="#ffffff" opacity={0.05} />
        ))}
        {/* Guide rings */}
        {rings?.map((y) => (
          <circle key={y} cx={cx} cy={cy} r={(y / maxYds) * maxR} fill="none" stroke="#ffffff" strokeOpacity={0.35} strokeDasharray="3 4" strokeWidth={1} />
        ))}
        {/* The circle that counts */}
        <circle
          cx={cx}
          cy={cy}
          r={maxR}
          fill="#ffffff"
          fillOpacity={0.22}
          stroke="#ffffff"
          strokeWidth={2.5 / Math.max(scale, 0.2)}
          style={{
            transform: `scale(${scale})`,
            transformOrigin: `${cx}px ${cy}px`,
            transition: "transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}
        />
        <Flag cx={cx} cy={cy} size={30} />
        {yards && (
          <g>
            <rect x={cx - 34} y={10} width={68} height={22} rx={11} fill="#0b2a14" fillOpacity={0.45} />
            <text x={cx} y={25.5} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight={700}>
              {yards} yds
            </text>
          </g>
        )}
        {radius && (
          <text
            x={cx + scale * maxR * 0.71 + 4}
            y={cy + scale * maxR * 0.71 + 14}
            fill="#ffffff"
            fontSize={13}
            fontWeight={700}
            style={{ transition: "all 380ms ease-out" }}
          >
            {radius} {unit}
          </text>
        )}
      </svg>
    </div>
  );
}

// Display only, for the Stock Club Test window: the same target, sized to
// the window as it's stepped. Drawn to scale up to 15 yds; wider windows
// zoom out to 30 with a dashed ring at 15 so the jump reads as a zoom.
export function DispersionTarget({ radius, yards }: { radius: number; yards?: number }) {
  const wide = radius > MAX_YDS;
  return <TargetArt radius={radius} yards={yards} maxYds={wide ? 30 : MAX_YDS} rings={wide ? [MAX_YDS] : undefined} />;
}

// Putting and chipping: the same picture in feet, to scale up to 10 ft. No
// radius (holed, up and down) draws only the hole.
export function ShortTarget({ radius }: { radius?: number }) {
  return <TargetArt radius={radius} maxYds={10} unit="ft" />;
}

// Big interactive version for the builder: the target plus size chips.
// `yards` is the block's target carry, shown on the flag when set.
export function DispersionPicker({ radius, yards, onChange }: { radius?: number; yards?: number; onChange: (yds: number) => void }) {
  return (
    <div>
      <TargetArt radius={radius} yards={yards} rings={CIRCLE_SIZES} />
      <div className="mt-2.5 grid grid-cols-4 gap-1.5">
        {CIRCLE_SIZES.map((y) => (
          <button
            key={y}
            type="button"
            onClick={() => onChange(y)}
            aria-pressed={radius === y}
            className={cn(
              "h-10 rounded-full border text-[15px] font-bold tabular-nums transition-colors",
              radius === y ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background active:bg-muted",
            )}
          >
            {y} yds
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">
        {radius && yards ? (
          <>Target <span className="text-foreground">{yards} yds</span> · Hit = inside <span className="text-foreground">{radius} yds</span>.</>
        ) : radius ? (
          <>Hit = inside <span className="text-foreground">{radius} yds</span> of your target.</>
        ) : (
          "Tap a size to set the circle."
        )}
      </p>
    </div>
  );
}

// Small badge for the runner, shared pages and block cards.
export function CircleBadge({ radius, className }: { radius: number; className?: string }) {
  const S = 44, c = S / 2;
  const r = 6 + (radius / MAX_YDS) * 14;
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className={cn("h-11 w-11 shrink-0", className)} aria-hidden>
      <circle cx={c} cy={c} r={c} fill="#5fae76" />
      <circle cx={c} cy={c} r={r} fill="#ffffff" fillOpacity={0.25} stroke="#ffffff" strokeWidth={1.75} />
      <Flag cx={c} cy={c + 4} size={13} />
    </svg>
  );
}

// ─── Fairway target ──────────────────────────────────────────────────────────

// Top-down fairway for scored tee shots: rough on both sides, the fairway
// strip down the middle, drawn to scale across the frame. A ball finishing
// inside the strip counts as a hit. `label` is the pill on top (a carry
// window or target), `compact` is the short runner version.
function FairwayArt({ width, label, compact }: { width: number; label?: string; compact?: boolean }) {
  const W = 300, H = compact ? 64 : 170, cx = W / 2;
  // The frame shows 80 yds across, more for very wide fairways.
  const span = Math.max(80, width + 20);
  const px = (Math.min(width, MAX_FAIRWAY) / span) * W;
  const left = cx - px / 2;
  const ids = useId().replace(/:/g, "");
  const rough = `rr-rough-${ids}`, fw = `rr-fw-${ids}`;
  return (
    <div className="overflow-hidden rounded-[14px] border border-border">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Fairway ${width} yards wide`}>
        <defs>
          <linearGradient id={rough} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#3f7f52" />
            <stop offset="50%" stopColor="#4c9a63" />
            <stop offset="100%" stopColor="#3f7f52" />
          </linearGradient>
          <linearGradient id={fw} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#8fd3a0" />
            <stop offset="100%" stopColor="#7cc48f" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill={`url(#${rough})`} />
        <g>
          <rect x={left} y={0} width={px} height={H} fill={`url(#${fw})`} />
          {/* Mowing stripes across the fairway */}
          {Array.from({ length: Math.ceil(H / 28) }, (_, i) => (
            <rect key={i} x={left} y={i * 28} width={px} height={14} fill="#ffffff" opacity={0.08} />
          ))}
          <line x1={left} y1={0} x2={left} y2={H} stroke="#ffffff" strokeWidth={2.5} />
          <line x1={left + px} y1={0} x2={left + px} y2={H} stroke="#ffffff" strokeWidth={2.5} />
        </g>
        {/* Center line */}
        <line x1={cx} y1={0} x2={cx} y2={H} stroke="#ffffff" strokeOpacity={0.55} strokeDasharray="4 5" strokeWidth={1.25} />
        {!compact && (
          <>
            {/* Ball on the tee at the bottom */}
            <circle cx={cx} cy={H - 16} r={5} fill="#ffffff" stroke="#0b2a14" strokeOpacity={0.25} />
            {/* Width marker */}
            <g>
              <line x1={left + 4} y1={H / 2 + 14} x2={left + px - 4} y2={H / 2 + 14} stroke="#ffffff" strokeWidth={1.5} />
              <path d={`M ${left + 4} ${H / 2 + 14} l 6 -4 v 8 Z`} fill="#ffffff" />
              <path d={`M ${left + px - 4} ${H / 2 + 14} l -6 -4 v 8 Z`} fill="#ffffff" />
            </g>
            <rect x={cx - 30} y={H / 2 - 14} width={60} height={20} rx={10} fill="#0b2a14" fillOpacity={0.45} />
            <text x={cx} y={H / 2 + 0.5} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight={700}>
              {width} yds
            </text>
          </>
        )}
        {compact && (
          <>
            <rect x={cx - 30} y={H / 2 - 10} width={60} height={20} rx={10} fill="#0b2a14" fillOpacity={0.45} />
            <text x={cx} y={H / 2 + 4.5} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight={700}>
              {width} yds
            </text>
          </>
        )}
        {label && !compact && (
          <g>
            <rect x={cx - 60} y={10} width={120} height={22} rx={11} fill="#0b2a14" fillOpacity={0.45} />
            <text x={cx} y={25.5} textAnchor="middle" fill="#ffffff" fontSize={13} fontWeight={700}>
              {label}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

// Builder version: the fairway plus width chips (20, 30, 40, 50) and a
// Custom stepper for any width from 10 to 80 yds.
export function FairwayPicker({ width, carry, onChange }: {
  width: number;
  carry?: { min: number; max: number };
  onChange: (yds: number) => void;
}) {
  const preset = (FAIRWAY_SIZES as readonly number[]).includes(width);
  const step = (d: number) => onChange(Math.max(MIN_FAIRWAY, Math.min(MAX_FAIRWAY, width + d)));
  return (
    <div>
      <FairwayArt width={width} label={carry ? `${carry.min} to ${carry.max} carry` : undefined} />
      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
        {FAIRWAY_SIZES.map((y) => (
          <button
            key={y}
            type="button"
            onClick={() => onChange(y)}
            aria-pressed={width === y}
            className={cn(
              "h-10 rounded-full border text-[15px] font-bold tabular-nums transition-colors",
              width === y ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background active:bg-muted",
            )}
          >
            {y}
          </button>
        ))}
        <button
          type="button"
          onClick={() => { if (preset) onChange(width === MAX_FAIRWAY ? MAX_FAIRWAY - 5 : width + 5); }}
          aria-pressed={!preset}
          className={cn(
            "h-10 rounded-full border text-[13px] font-bold transition-colors",
            !preset ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background active:bg-muted",
          )}
        >
          Custom
        </button>
      </div>
      {!preset && (
        <div className="mt-2 flex items-center justify-center gap-3">
          <button type="button" onClick={() => step(-1)} aria-label="Narrower" className="h-10 w-10 rounded-full border border-border bg-background text-[20px] font-bold active:bg-muted">-</button>
          <span className="min-w-[72px] text-center font-stats text-[28px] leading-none tabular-nums">{width} yds</span>
          <button type="button" onClick={() => step(1)} aria-label="Wider" className="h-10 w-10 rounded-full border border-border bg-background text-[20px] font-bold active:bg-muted">+</button>
        </div>
      )}
      <p className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">
        Hit = within <span className="text-foreground">{width / 2} yds left or right</span>{carry ? <> and <span className="text-foreground">{carry.min} to {carry.max}</span> carry</> : null}.
      </p>
    </div>
  );
}

// Display only, for the Fairway Finder setup: the fairway at the chosen width.
export function FairwayTarget({ width }: { width: number }) {
  return <FairwayArt width={width} />;
}

// Short strip for the runner, a reminder of the target.
export function FairwayStrip({ width }: { width: number }) {
  return (
    <div className="mx-auto w-full max-w-[260px]">
      <FairwayArt width={width} compact />
    </div>
  );
}
