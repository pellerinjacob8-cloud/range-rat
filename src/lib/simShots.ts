import type { PracticeBlock } from "./practicePlan";
import { classifyMonitorShot, summarize, type ShotResult, type TestShot } from "./tests";

// Sim mode (launch monitor), a switch on any session. Scored full swing blocks
// take a carry and offline number per ball, typed by hand. Hit or miss comes
// from the same math as the Stock Club Test: in when the ball finishes inside
// the block's circle around the target, otherwise named by the bigger miss.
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

type AimBlock = Pick<PracticeBlock, "score" | "short" | "yards" | "random">;

// Blocks that can use the carry and offline entry: scored full swing blocks.
// Streak (pressure) blocks are putting only.
export function isSimBlock(b: AimBlock | undefined): boolean {
  return !!b && !!b.score && !b.short && !b.score.streak;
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
// Offline wins when both miss. No carry window: carry is only tracked.
export function isFairwayBlock(b: PracticeBlock | undefined): boolean {
  return !!b?.score?.fairway && !b.short;
}

export function classifyFairwayShot(width: number, window: { min: number; max: number } | undefined, carry: number | undefined, offline: number): ShotResult {
  if (Math.abs(offline) > width / 2) return offline < 0 ? "left" : "right";
  if (window && carry !== undefined) {
    if (carry < window.min) return "short";
    if (carry > window.max) return "long";
  }
  return "in";
}

// The carry a fairway shot is measured against: the middle of its window.
export function carryMid(window: { min: number; max: number }): number {
  return Math.round((window.min + window.max) / 2);
}

export function classifySimShot(target: number, radius: number, carry: number, offline: number): ShotResult {
  return classifyMonitorShot("stock", target, radius, carry, offline);
}

// "148, 3 R" for the last ball logged.
export function shotLine(s: SimShot): string {
  const off = s.offline ?? 0;
  const side = off === 0 ? "online" : `${Math.abs(off)} ${off < 0 ? "L" : "R"}`;
  return s.carry === undefined ? side : `${s.carry} carry, ${side}`;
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
      return { target, result, ...(carry !== undefined ? { carry } : {}), ...(offline !== undefined ? { offline } : {}) };
    })
    .filter((s): s is SimShot => s !== null);
  return shots.length ? shots : undefined;
}
