import { useId } from "react";
import { CIRCLE_SIZES } from "@/lib/drills";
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
function TargetArt({ radius, yards, maxYds = MAX_YDS, rings }: { radius?: number; yards?: number; maxYds?: number; rings?: readonly number[] }) {
  const W = 300, H = 170, cx = W / 2, cy = H / 2;
  const maxR = 76; // px for maxYds
  const scale = radius ? Math.min(radius, maxYds) / maxYds : 0;
  const turf = `rr-turf-${useId().replace(/:/g, "")}`;
  return (
    <div className="overflow-hidden rounded-[14px] border border-border">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={radius ? `Circle of ${radius} yards around the target` : "Target"}>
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
            {radius} yds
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
              "h-10 rounded-full border text-[14px] font-bold tabular-nums transition-colors",
              radius === y ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background active:bg-muted",
            )}
          >
            {y} yds
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[13.5px] font-semibold text-muted-foreground">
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
