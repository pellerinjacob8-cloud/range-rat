import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";

// One box per ball on a scored block, the same round style as the putting
// sets: Hit fills the next box with a green check, Miss with a soft red X,
// each with a quick pop. A gold notch sits after the box that passes the
// block. More than 12 balls wrap to two even rows. One shot blocks get a
// single big box.
export function BallSlots({ taps, balls, need }: { taps: string; balls: number; need: number }) {
  if (balls === 1) {
    const t = taps[0];
    return (
      <div className="flex justify-center">
        <span
          key={t ?? "empty"}
          className={cn(
            "flex h-20 w-20 items-center justify-center rounded-full",
            t === "h" && "rr-pop bg-ok/15 text-ok",
            t === "m" && "rr-pop bg-destructive/10 text-destructive/80",
            !t && "border-2 border-dashed border-border",
          )}
        >
          {t === "h" ? <Check className="h-10 w-10" strokeWidth={3} /> : t === "m" ? <X className="h-10 w-10" strokeWidth={3} /> : null}
        </span>
      </div>
    );
  }

  const perRow = balls > 12 ? Math.ceil(balls / 2) : balls;
  const gap = 8;
  // Fit a row in about 330px, between 20 and 32px per box.
  const size = Math.max(20, Math.min(32, Math.floor((330 - gap * (perRow - 1)) / perRow)));
  const icon = Math.round(size * 0.5);
  return (
    <div
      className="mx-auto grid justify-center"
      style={{ gridTemplateColumns: `repeat(${perRow}, ${size}px)`, gap }}
      aria-label={`${[...taps].filter((c) => c === "h").length} hits, ${[...taps].filter((c) => c === "m").length} misses, ${balls} balls`}
    >
      {Array.from({ length: balls }, (_, i) => {
        const t = taps[i];
        const latest = i === taps.length - 1;
        return (
          <span key={i} className="relative" style={{ width: size, height: size }}>
            <span
              key={t ?? "empty"}
              className={cn(
                "flex h-full w-full items-center justify-center rounded-full",
                t === "h" && "bg-ok/15 text-ok",
                t === "m" && "bg-destructive/10 text-destructive/80",
                !t && "border-2 border-dashed border-border",
                t && latest && "rr-pop",
              )}
            >
              {t === "h" ? <Check style={{ width: icon, height: icon }} strokeWidth={3} /> : t === "m" ? <X style={{ width: icon, height: icon }} strokeWidth={3} /> : null}
            </span>
            {i === need - 1 && need < balls && (
              <span aria-hidden className="absolute top-[-3px] bottom-[-3px] w-[3px] rounded-full bg-gold" style={{ right: -(gap / 2) - 1.5 }} />
            )}
          </span>
        );
      })}
    </div>
  );
}
