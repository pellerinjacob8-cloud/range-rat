import { CIRCLE_SIZES, FINAL_TEST_ID } from "./drills";
import type { PracticeBlock } from "./practicePlan";
import { circleMiss, classifyMonitorShot, insideCircle, summarize, type MissPart, type ShotResult, type TestShot } from "./tests";

// Sim mode (launch monitor), a switch on any session. Scored full swing blocks
// take a carry and offline number per ball, typed by hand. Hit or miss comes
// from the same math as the Stock Club Test: in when the ball finishes inside
// the block's circle around the target, otherwise named by the bigger miss,
// with both parts of the miss kept in `miss`.
// Each logged ball also adds an "h" or "m" to the block's taps, so ball boxes,
// pass marks and saving work the same as Range mode.

export type SimShot = TestShot;
// Per block, lined up with its taps: the logged shot for a Sim ball, null for
// a ball tapped Hit or Miss in Range mode. May be shorter than the taps when
// the latest balls were Range balls.
export type BallShots = (SimShot | null)[];
export type BlockShots = Record<string, BallShots>;

// Older scored blocks have no circle. Sim mode uses the builder's default.
export const SIM_DEFAULT_RADIUS = 5;

type AimBlock = Pick<PracticeBlock, "score" | "short" | "yards" | "random"> & { id?: string };

// Blocks that can use the carry and offline entry: scored full swing blocks.
// Streak (pressure) blocks are putting only, and the final test on Standard
// sessions is always Hit or Miss.
export function isSimBlock(b: AimBlock | undefined): boolean {
  return !!b && !!b.score && !b.short && !b.score.streak && b.id !== FINAL_TEST_ID;
}

// Sim also needs something to measure against: a target yardage, a random
// number or a fairway. Without one the block keeps Hit and Miss.
export function simReady(b: AimBlock | undefined): boolean {
  return isSimBlock(b) && (!!b!.yards || !!b!.random || !!b!.score?.fairway);
}

// The block's shots with one entry per tap, Range balls as null.
export function alignShots(shots: BallShots | undefined, taps: number): BallShots {
  return Array.from({ length: taps }, (_, i) => shots?.[i] ?? null);
}

export function simRadius(b: PracticeBlock): number {
  return b.score?.radius ?? SIM_DEFAULT_RADIUS;
}

// Fairway blocks: left or right when the ball finishes outside half the
// width; with a carry window, short or long when the carry misses it.
// `result` is the line when both miss. No carry window: carry is only tracked.
export function isFairwayBlock(b: PracticeBlock | undefined): boolean {
  return !!b?.score?.fairway && !b.short;
}

export function classifyFairwayShot(width: number, window: { min: number; max: number } | undefined, carry: number | undefined, offline: number): ShotResult {
  const parts = fairwayMiss(width, window, carry, offline);
  return parts[parts.length - 1] ?? "in";
}

// Both parts of a fairway miss, each judged on its own: the line against half
// the width, the distance against the carry window when there is one.
export function fairwayMiss(width: number, window: { min: number; max: number } | undefined, carry: number | undefined, offline: number): MissPart[] {
  const parts: MissPart[] = [];
  if (window && carry !== undefined) {
    if (carry < window.min) parts.push("short");
    else if (carry > window.max) parts.push("long");
  }
  if (Math.abs(offline) > width / 2) parts.push(offline < 0 ? "left" : "right");
  return parts;
}

// The carry a fairway shot is measured against when the block has no target:
// the middle of its window.
export function carryMid(window: { min: number; max: number }): number {
  return Math.round((window.min + window.max) / 2);
}

export function classifySimShot(target: number, radius: number, carry: number, offline: number): ShotResult {
  return classifyMonitorShot("stock", target, radius, carry, offline);
}

// "148 carry to 150, 3 R" for the last ball logged. The target is named
// because a random block already shows the next one.
export function shotLine(s: SimShot): string {
  const off = s.offline ?? 0;
  const side = off === 0 ? "online" : `${Math.abs(off)} ${off < 0 ? "L" : "R"}`;
  return s.carry === undefined ? side : `${s.carry} carry${s.target !== null ? ` to ${s.target}` : ""}, ${side}`;
}

// Every logged ball across a finished session, or empty when none.
export function allSimShots(blocks: { sim?: SimShot[] }[]): SimShot[] {
  return blocks.flatMap((b) => b.sim ?? []);
}

export function simSummary(shots: SimShot[]) {
  // Targets change block to block, so the average carry means nothing here.
  const s = summarize(shots);
  return { ...s, avgCarry: undefined };
}

// Read back from saved block scores; anything malformed is dropped.
export function parseSimShots(raw: unknown): SimShot[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const results: ShotResult[] = ["in", "left", "right", "short", "long"];
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const shots = raw
    .map((x): SimShot | null => {
      if (!x || typeof x !== "object") return null;
      const r = x as Record<string, unknown>;
      const result = results.includes(r.result as ShotResult) ? (r.result as ShotResult) : null;
      // Fairway shots with no carry window have no target (null).
      const target = r.target === null ? null : num(r.target);
      if (!result || target === undefined) return null;
      const carry = num(r.carry), offline = num(r.offline);
      const miss = Array.isArray(r.miss) ? r.miss.filter((m): m is MissPart => m !== "in" && results.includes(m as ShotResult)) : [];
      return { target, result, ...(carry !== undefined ? { carry } : {}), ...(offline !== undefined ? { offline } : {}), ...(miss.length ? { miss } : {}) };
    })
    .filter((s): s is SimShot => s !== null);
  return shots.length ? fillMiss(shots) : undefined;
}

// Balls saved before 2026-12-27 kept only the bigger miss, and the block's
// circle size wasn't saved. The size is read back from which balls were in and
// out; when none fits (a fairway with a carry window) the one miss stays.
function fillMiss(shots: SimShot[]): SimShot[] {
  const off = (s: SimShot) => s.offline ?? 0;
  const old = shots.filter((s) => !s.miss && s.target !== null && s.carry !== undefined);
  if (!old.some((s) => s.result !== "in")) return shots;
  const fits = CIRCLE_SIZES.filter((r) => old.every((s) => insideCircle(s.carry! - s.target!, off(s), r) === (s.result === "in")));
  const radius = fits.includes(SIM_DEFAULT_RADIUS) ? SIM_DEFAULT_RADIUS : fits[0];
  if (!radius) return shots;
  return shots.map((s) => {
    if (s.miss || s.result === "in" || s.target === null || s.carry === undefined) return s;
    return { ...s, miss: circleMiss(s.carry - s.target, off(s), radius) };
  });
}
