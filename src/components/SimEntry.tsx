import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { circleMiss, missLabel, missNote, missPattern, missTip, type TestSummary } from "@/lib/tests";
import { carryMid, classifyFairwayShot, classifySimShot, fairwayMiss, simSummary, type SimShot } from "@/lib/simShots";

// Sim mode pieces for custom sessions. The entry and the miss grid match the
// Stock Club Test's launch monitor screens (same fields, sizes and colors).

const clean = (v: string) => v.replace(",", ".").replace(/[^0-9.]/g, "");
const yds = (n: number) => `${Math.round(n * 10) / 10} ${Math.round(n * 10) === 10 ? "yd" : "yds"}`;

// Carry, offline with an L/R switch that stays on the last side used, one big
// Log button. A line above the button says In or Out, which way and how far,
// before the ball is logged. Used by Sim mode and the launch monitor tests.
// Fairway blocks score on offline (and the carry window when one is set);
// without a window the carry box is optional and only tracked.
export function SimShotEntry({ target, radius, fairway, needOffline, disabled, autoFocus, onLog }: {
  target?: number;
  radius: number;
  fairway?: { width: number; carry?: { min: number; max: number } };
  needOffline?: boolean; // Fairway Finder: a ball needs an offline number
  disabled?: boolean;
  autoFocus?: boolean;
  onLog: (s: SimShot) => void;
}) {
  const carryRef = useRef<HTMLInputElement>(null);
  const offRef = useRef<HTMLInputElement>(null);
  const [carry, setCarry] = useState("");
  const [offline, setOffline] = useState("");
  const [side, setSide] = useState<"L" | "R">("R");
  useEffect(() => { if (autoFocus) carryRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const carryNum = carry.trim() === "" ? undefined : Number(carry);
  const carryOk = carryNum !== undefined && Number.isFinite(carryNum) && carryNum > 0 && carryNum < 450;
  // Fairway with no carry window: carry can be left blank.
  const carryOptional = !!fairway && !fairway.carry;
  const offAbs = offline.trim() === "" ? 0 : Number(offline);
  const offNum = side === "L" ? -offAbs : offAbs;
  const valid = !disabled
    && (carryOk || (carryOptional && carry.trim() === ""))
    && Number.isFinite(offAbs)
    && (!needOffline || offline.trim() !== "")
    && (!!fairway || target !== undefined);

  // The number carry is measured against: the block's target, or the middle of
  // a carry window on a fairway block that has none.
  const aim = target ?? (fairway?.carry ? carryMid(fairway.carry) : undefined);
  const result = !valid ? null
    : fairway ? classifyFairwayShot(fairway.width, fairway.carry, carryOk ? carryNum : undefined, offNum)
    : classifySimShot(target!, radius, carryNum!, offNum);
  const miss = !valid ? []
    : fairway ? fairwayMiss(fairway.width, fairway.carry, carryOk ? carryNum : undefined, offNum)
    : circleMiss(carryNum! - target!, offNum, radius);

  let line = "";
  if (result && !fairway) {
    const dist = Math.hypot(carryNum! - target!, offNum);
    // Just outside: enough decimals that it never reads "Out, 10 yds away".
    const away = result !== "in" && Math.round(dist * 10) / 10 <= radius ? `just over ${yds(radius)} away` : `${yds(dist)} away`;
    line = result === "in" ? `In, ${away}` : `Out: ${missLabel(miss).toLowerCase()}, ${away}`;
  } else if (result && fairway && (carry.trim() || offline.trim())) {
    // Say how far outside the fairway or the carry window the ball was.
    const past = miss.map((m) =>
      m === "short" ? `${yds(fairway.carry!.min - carryNum!)} short`
      : m === "long" ? `${yds(carryNum! - fairway.carry!.max)} long`
      : `${yds(offAbs - fairway.width / 2)} too far ${m}`);
    line = result === "in" ? "In the fairway" : `Out: ${past.join(" and ")}`;
  }

  const carryHint = carryOptional ? "Optional" : aim !== undefined ? String(aim) : "yds";

  const log = () => {
    if (!valid || !result) return;
    onLog({
      target: fairway && !fairway.carry ? null : aim ?? null,
      result,
      ...(carryOk ? { carry: carryNum! } : {}),
      offline: offNum,
      ...(miss.length ? { miss } : {}),
    });
    setCarry("");
    setOffline("");
    // Keep the keyboard up for the next ball.
    carryRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="rounded-2xl border border-border bg-card px-4 py-3 text-left">
          <span className="text-muted-foreground type-label">Carry</span>
          <input
            ref={carryRef}
            inputMode="decimal"
            enterKeyHint="next"
            disabled={disabled}
            value={carry}
            onChange={(e) => setCarry(clean(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter") offRef.current?.focus({ preventScroll: true }); }}
            placeholder={carryHint}
            aria-label="Carry in yards"
            className="mt-1 w-full bg-transparent font-stats text-[34px] leading-none tabular-nums outline-none placeholder:text-muted-foreground/40"
          />
        </label>
        <div className="rounded-2xl border border-border bg-card px-4 py-3 text-left">
          <span className="text-muted-foreground type-label">Offline</span>
          <div className="mt-1 flex items-center gap-2">
            <input
              ref={offRef}
              inputMode="decimal"
              enterKeyHint="done"
              disabled={disabled}
              value={offline}
              onChange={(e) => setOffline(clean(e.target.value))}
              onKeyDown={(e) => { if (e.key === "Enter") log(); }}
              placeholder="0"
              aria-label="Offline in yards"
              className="w-full min-w-0 bg-transparent font-stats text-[34px] leading-none tabular-nums outline-none placeholder:text-muted-foreground/40"
            />
            <div className="flex shrink-0 overflow-hidden rounded-[10px] border border-border">
              {(["L", "R"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSide(s)}
                  aria-pressed={side === s}
                  aria-label={s === "L" ? "Left" : "Right"}
                  className={cn("px-2.5 py-1.5 text-[13px] font-bold", side === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {/* In or Out before it's logged, so a wrong side is easy to spot. */}
      <p aria-live="polite" className={cn("min-h-[22px] text-center text-[15px] font-semibold leading-snug", result === "in" ? "text-ok" : "text-foreground")}>
        {line}
      </p>
      <button
        type="button"
        disabled={!valid}
        onClick={log}
        className={cn(
          "h-16 w-full rounded-[14px] transition-colors disabled:opacity-40 type-button",
          result === "in" ? "bg-ok text-white" : "bg-primary text-primary-foreground",
        )}
      >
        Log ball
      </button>
    </div>
  );
}

// Long, short, left, right and in, laid out like where the ball finished.
// `lineOnly` (fairway blocks with no carry window) shows Left, In, Right.
export function MissGrid({ misses, hits, lineOnly }: { misses: TestSummary["misses"]; hits: number; lineOnly?: boolean }) {
  const cell = (label: string, n: number, center = false) => (
    <div className={cn(
      "flex flex-col items-center justify-center rounded-[14px] py-2.5",
      center ? "bg-ok/15 text-ok" : n > 0 ? "bg-muted" : "bg-muted/40 text-muted-foreground",
    )}>
      <span className="font-stats text-[26px] leading-none tabular-nums">{n}</span>
      <span className="mt-0.5 type-label">{label}</span>
    </div>
  );
  if (lineOnly) {
    return (
      <div className="mt-3 grid grid-cols-3 gap-2">
        {cell("Left", misses.left)}{cell("Fairway", hits, true)}{cell("Right", misses.right)}
      </div>
    );
  }
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      <span />{cell("Long", misses.long)}<span />
      {cell("Left", misses.left)}{cell("In", hits, true)}{cell("Right", misses.right)}
      <span />{cell("Short", misses.short)}<span />
    </div>
  );
}

// End of session report in Sim mode: where the misses went, the pattern line
// ("Most misses were short and left (5 of 9)."), one tip, and carry and offline numbers.
// Sim balls only: `scoredBalls` is every scored ball, Range ones included.
export function SimReport({ shots, scoredBalls }: { shots: SimShot[]; scoredBalls: number }) {
  if (shots.length === 0) return null;
  const s = simSummary(shots);
  const pattern = missPattern(s);
  const tip = missTip(s);
  const totalMisses = s.total - s.hits;
  // Every ball came from a fairway block with no carry window: only left,
  // right and in the fairway mean anything.
  const lineOnly = shots.every((x) => x.target === null);
  const anyFairway = shots.some((x) => x.target === null);
  const items: { label: string; value: string; sub: string }[] = [];
  if (s.carryBias !== undefined) {
    items.push({ label: "Carry vs target", value: `${Math.abs(s.carryBias)}`, sub: s.carryBias === 0 ? "yds, dead on" : s.carryBias < 0 ? "yds short on average" : "yds long on average" });
  }
  if (s.offlineSpread !== undefined) items.push({ label: "Offline spread", value: `±${s.offlineSpread}`, sub: "yds (1 SD)" });
  return (
    <div className="mt-4 w-full rounded-2xl border border-border bg-card px-4 py-4 text-left">
      <p className="text-muted-foreground type-label">Where the misses went</p>
      <MissGrid misses={s.misses} hits={s.hits} lineOnly={lineOnly} />
      {missNote(s) && <p className="mt-2 text-[13px] text-muted-foreground">{missNote(s)}</p>}
      <p className="mt-3 text-[15px] font-semibold">
        {pattern ?? (totalMisses === 0 ? `No misses. Every logged ball ${lineOnly ? "found the fairway" : anyFairway ? "hit its target" : "finished in the circle"}.` : `${totalMisses} ${totalMisses === 1 ? "miss" : "misses"}. Not enough to call a pattern yet.`)}
      </p>
      {tip && <p className="mt-1 text-[13px] text-muted-foreground">{tip}</p>}
      {items.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {items.map((it) => (
            <div key={it.label} className="rounded-2xl border border-border bg-background p-3">
              <p className="text-muted-foreground type-label">{it.label}</p>
              <p className="mt-1 font-stats text-[28px] leading-none tabular-nums text-primary">{it.value}</p>
              <p className="mt-0.5 text-[13px] font-semibold text-muted-foreground">{it.sub}</p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-[13px] text-muted-foreground">
        {scoredBalls > shots.length
          ? `Covers the ${shots.length} sim ${shots.length === 1 ? "ball" : "balls"} out of ${scoredBalls} scored.`
          : `From ${shots.length} sim ${shots.length === 1 ? "ball" : "balls"} in scored blocks.`}
      </p>
    </div>
  );
}
