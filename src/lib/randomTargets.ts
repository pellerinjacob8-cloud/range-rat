import type { RandomClub, RandomSpec } from "./drills";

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

// Club and yardage: a shot can be up to 15% shorter than the club's stock
// carry (a partial swing; 8% for a driver) or a little longer, never more
// than 5%.
const MIX_SHORT = 0.85;
const MIX_SHORT_DRIVER = 0.92;
const MIX_LONG = 1.05;
// The shorter and longer extra clubs join only with this many yards of room
// inside the range, so they never sit on one number at the edge.
const MIX_EXTRA_ROOM = 5;
export const MAX_MIX_CLUBS = 10;

// The yards a club can sensibly hit inside the range, or null if none.
function mixBand(club: RandomClub, min: number, max: number): { lo: number; hi: number } | null {
  const short = /driver/i.test(club.name) ? MIX_SHORT_DRIVER : MIX_SHORT;
  const lo = Math.max(min, Math.round(club.carry * short));
  const hi = Math.min(max, Math.round(club.carry * MIX_LONG));
  return lo <= hi ? { lo, hi } : null;
}

function roomy(club: RandomClub | undefined, min: number, max: number): club is RandomClub {
  const band = club ? mixBand(club, min, max) : null;
  return !!band && band.hi - band.lo >= MIX_EXTRA_ROOM;
}

// The clubs for a Club and yardage block: every club whose stock carry falls
// inside the range, plus the next club shorter and the next club longer when
// they can still reach a number inside it. A range no club fits gets the
// nearest club. `clubs` holds the bag with carries (no putter).
export function mixClubs(clubs: RandomClub[], min: number, max: number): RandomClub[] {
  const lo = Math.min(min, max), hi = Math.max(min, max);
  const sorted = clubs.filter((c) => c.carry > 0).sort((a, b) => b.carry - a.carry);
  const inside = sorted.filter((c) => c.carry >= lo && c.carry <= hi);
  const longer = [...sorted].reverse().find((c) => c.carry > hi);
  const shorter = sorted.find((c) => c.carry < lo);
  const pool = [
    ...(roomy(longer, lo, hi) ? [longer] : []),
    ...inside,
    ...(roomy(shorter, lo, hi) ? [shorter] : []),
  ];
  if (pool.length === 0 && sorted.length > 0) {
    const gap = (c: RandomClub) => (c.carry < lo ? lo - c.carry : c.carry - hi);
    pool.push(sorted.reduce((best, c) => (gap(c) < gap(best) ? c : best)));
  }
  return pool.slice(0, MAX_MIX_CLUBS).map((c) => ({ name: c.name, carry: Math.round(c.carry) }));
}

function cleanClubs(raw: unknown): RandomClub[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is { name: string; carry: number } =>
      !!c && typeof c === "object" && typeof (c as any).name === "string" && typeof (c as any).carry === "number" && Number.isFinite((c as any).carry))
    .map((c) => ({ name: c.name.trim().slice(0, 30), carry: Math.round(c.carry) }))
    .filter((c) => c.name && c.carry >= RANDOM_MIN_YARDS && c.carry <= RANDOM_MAX_YARDS)
    .slice(0, MAX_MIX_CLUBS);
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
  const clubs = r.mode === "mix" ? cleanClubs(r.clubs) : [];
  // A Club and yardage block with no clubs left shows a number only.
  const mode = r.mode === "club" ? "club" : r.mode === "mix" && clubs.length ? "mix" : "yardage";
  const seed = num(r.seed);
  return { random: { min, max, mode, ...(mode === "mix" ? { clubs } : {}), seed: seed >= 0 ? seed : newSeed() } };
}

// Saved sessions and shares keep the range (and the clubs), not the seed.
export function withoutSeed(spec: RandomSpec): RandomSpec {
  return { min: spec.min, max: spec.max, mode: spec.mode, ...(spec.mode === "mix" && spec.clubs ? { clubs: spec.clubs } : {}) };
}

// Small seeded generator (mulberry32).
function rand01(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function ballSeed(spec: RandomSpec, i: number, salt = 0): number {
  return ((spec.seed ?? 0) + Math.imul(i + 1, 0x9e3779b1) + salt) >>> 0;
}

// Club and yardage, ball `i`: a club from the block's clubs and a number
// near its stock carry, about three in four shorter than stock and the rest
// a touch longer, always inside the range.
export function mixShotAt(spec: RandomSpec, i: number): { club: string; yards: number } | null {
  const clubs = spec.mode === "mix" ? spec.clubs ?? [] : [];
  if (!clubs.length) return null;
  const club = clubs[Math.floor(rand01(ballSeed(spec, i, 0x51ed27)) * clubs.length)];
  const band = mixBand(club, spec.min, spec.max);
  // A range no club reaches has only the nearest club: a number in the 10
  // yards of the range closest to its carry.
  if (!band) {
    const near = club.carry < spec.min
      ? { lo: spec.min, hi: Math.min(spec.max, spec.min + 10) }
      : { lo: Math.max(spec.min, spec.max - 10), hi: spec.max };
    return { club: club.name, yards: near.lo + Math.floor(rand01(ballSeed(spec, i)) * (near.hi - near.lo + 1)) };
  }
  const stock = Math.min(Math.max(club.carry, band.lo), band.hi);
  const longer = rand01(ballSeed(spec, i, 0x2c1b3c6d)) >= 0.75;
  let lo = band.lo, hi = band.hi;
  if (longer && stock < band.hi) lo = stock + 1;
  else if (!longer && stock > band.lo) hi = stock;
  return { club: club.name, yards: lo + Math.floor(rand01(ballSeed(spec, i)) * (hi - lo + 1)) };
}

// The target for ball `i` (from 0), any whole yard inside the range.
export function targetAt(spec: RandomSpec, i: number): number {
  const mix = mixShotAt(spec, i);
  if (mix) return mix.yards;
  return spec.min + Math.floor(rand01(ballSeed(spec, i)) * (spec.max - spec.min + 1));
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
