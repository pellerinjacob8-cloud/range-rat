import type { RandomSpec } from "./drills";

// Random blocks: every ball gets a new target yardage inside a range. The
// targets come from a seed kept on the running block, so a resumed session
// shows the same numbers, while each new run of a saved session gets new ones.

export const RANDOM_PRESETS: { min: number; max: number }[] = [
  { min: 50, max: 100 },
  { min: 50, max: 150 },
  { min: 100, max: 150 },
  { min: 100, max: 200 },
  { min: 150, max: 250 },
];

export const RANDOM_MIN_YARDS = 10;
export const RANDOM_MAX_YARDS = 350;

// Club control: targets from about 80% to 103% of the club's stock carry,
// so a 150 yard 7 iron gets 120 to 155.
export function clubRange(carry: number): { min: number; max: number } {
  const min = Math.max(RANDOM_MIN_YARDS, Math.round(carry * 0.8));
  const max = Math.max(min + 1, Math.round(carry * 1.03));
  return { min, max };
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

// A stored random setting, checked. A missing seed gets a fresh one.
export function cleanRandom(raw: unknown): { random: RandomSpec } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : NaN);
  let min = num(r.min), max = num(r.max);
  if (!(min >= RANDOM_MIN_YARDS) || !(max >= RANDOM_MIN_YARDS)) return null;
  min = Math.min(min, RANDOM_MAX_YARDS);
  max = Math.min(max, RANDOM_MAX_YARDS);
  if (max < min) [min, max] = [max, min];
  if (max === min) max = Math.min(RANDOM_MAX_YARDS, min + 1);
  const mode = r.mode === "club" ? "club" : "yardage";
  const seed = num(r.seed);
  return { random: { min, max, mode, seed: seed >= 0 ? seed : newSeed() } };
}

// Saved sessions and shares keep the range, not the seed.
export function withoutSeed(spec: RandomSpec): RandomSpec {
  return { min: spec.min, max: spec.max, mode: spec.mode };
}

// Small seeded generator (mulberry32).
function rand01(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// The target for ball `i` (from 0), any whole yard inside the range.
export function targetAt(spec: RandomSpec, i: number): number {
  const seed = (spec.seed ?? 0) + Math.imul(i + 1, 0x9e3779b1);
  return spec.min + Math.floor(rand01(seed >>> 0) * (spec.max - spec.min + 1));
}

export function targetsFor(spec: RandomSpec, balls: number): number[] {
  return Array.from({ length: Math.max(0, balls) }, (_, i) => targetAt(spec, i));
}

export function rangeLabel(spec: { min: number; max: number }): string {
  return `${spec.min} to ${spec.max} yds`;
}

// ─── Random Practice (/play) range ───────────────────────────────────────────

// null = every club in the bag (the original mode). A range picks a random
// yardage inside it and the bag club whose carry is closest.
const PLAY_RANGE_KEY = "range-rat:random-range";

export function loadPlayRange(): { min: number; max: number } | null {
  try {
    const r = cleanRandom(JSON.parse(localStorage.getItem(PLAY_RANGE_KEY) ?? "null"));
    return r ? { min: r.random.min, max: r.random.max } : null;
  } catch { return null; }
}

export function savePlayRange(r: { min: number; max: number } | null) {
  try {
    if (r) localStorage.setItem(PLAY_RANGE_KEY, JSON.stringify({ min: r.min, max: r.max }));
    else localStorage.removeItem(PLAY_RANGE_KEY);
  } catch {}
}
