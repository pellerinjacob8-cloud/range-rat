import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { RESULT_LABELS, missPattern, missTip, type TestSummary } from "@/lib/tests";
import { carryMid, classifyFairwayShot, classifySimShot, simSummary, type SimShot } from "@/lib/simShots";

// Sim mode pieces for custom sessions. The entry and the miss grid match the
// Stock Club Test's launch monitor screens (same fields, sizes and colors).

// Carry, offline with an L/R switch, one big Log button. The button shows
// what the ball counts as before it is logged. Fairway blocks score on
// offline (and the carry window when one is set); without a window the
// carry box is optional and only tracked.
export function SimShotEntry({ target, radius, fairway, disabled, onLog }: {
  target?: number;
  radius: number;
  fairway?: { width: number; carry?: { min: number; max: number } };
  disabled?: boolean;
  onLog: (s: SimShot) => void;
}) {
  const carryRef = useRef<HTMLInputElement>(null);
  const offRef = useRef<HTMLInputElement>(null);
  const [carry, setCarry] = useState("");
  const [offline, setOffline] = useState("");
  const [side, setSide] = useState<"L" | "R">("R");

  const carryNum = carry.trim() === "" ? undefined : Number(carry);
  const offAbs = offline.trim() === "" ? 0 : Number(offline);
  const offNum = offAbs * (side === "L" ? -1 : 1);
  const carryOk = carryNum !== undefined && Number.isFinite(carryNum) && carryNum > 0 && carryNum < 450;
  // Fairway with no carry window: carry can be left blank.
  const carryOptional = !!fairway && !fairway.carry && carry.trim() === "";
  const valid = !disabled
    && (carryOk || carryOptional)
    && Number.isFinite(offNum)
    && (!!fairway || target !== undefined);
  const preview = !valid ? null
    : fairway ? classifyFairwayShot(fairway.width, fairway.carry, carryOk ? carryNum : undefined, offNum)
    : classifySimShot(target!, radius, carryNum!, offNum);
  const shotTarget = fairway ? (fairway.carry ? carryMid(fairway.carry) : null) : target!;
  const carryHint = fairway ? (fairway.carry ? String(carryMid(fairway.carry)) : "Optional") : String(target);

  const log = () => {
    if (!valid || !preview) return;
    onLog({ target: shotTarget, result: preview, ...(carryOk ? { carry: carryNum! } : {}), offline: offNum });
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
            onChange={(e) => setCarry(e.target.value.replace(/[^0-9.]/g, ""))}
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
              onChange={(e) => setOffline(e.target.value.replace(/[^0-9.]/g, ""))}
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
      <button
        type="button"
        disabled={!valid}
        onClick={log}
        className={cn(
          "h-16 w-full rounded-[14px] transition-colors disabled:opacity-40 type-button",
          preview === "in" ? "bg-ok text-white" : "bg-primary text-primary-foreground",
        )}
      >
        {preview ? `Log ball: ${fairway && preview === "in" ? "Fairway" : RESULT_LABELS[preview]}` : "Log ball"}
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
// ("Most misses went short (5 of 9)."), one tip, and carry and offline numbers.
// Sim balls only: `scoredBalls` is every scored ball, Range ones included.
export function SimReport({ shots, scoredBalls }: { shots: SimShot[]; scoredBalls: number }) {
  if (shots.length === 0) return null;
  const s = simSummary(shots);
  const pattern = missPattern(s.misses);
  const tip = missTip(s.misses);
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
