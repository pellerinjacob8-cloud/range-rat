// Consistency tests: repeatable, scored range tests for dispersion and
// distance control. One tap per ball (In, Left, Right, Short, Long), or a
// carry and offline number from a launch monitor. Taking a test and seeing
// today's result, last score and best is free; history and trends are Pro.

// ─── Types ────────────────────────────────────────────────────────────────────

export type TestId = "stock" | "ladder" | "fairway";
export type ShotResult = "in" | "left" | "right" | "short" | "long";
export type MissPart = Exclude<ShotResult, "in">;

export interface TestShot {
  target: number | null; // carry target in yards; null for Fairway Finder
  result: ShotResult;
  carry?: number;   // launch monitor carry, yards
  offline?: number; // launch monitor offline, yards; negative = left
  // Every way the ball missed, distance first: ["short", "left"]. `result`
  // keeps the bigger one. Absent on hits, tapped balls and older shots.
  miss?: MissPart[];
}

export interface TestConfig {
  testId: TestId;
  club: string;      // club name, e.g. "7 Iron"
  clubType: string;  // bag type: driver, wood, hybrid, iron, wedge
  target: number | null; // Stock: target carry. Ladder: first rung. Fairway: null
  step?: number;     // Ladder only: yards between rungs
  window: number;    // Stock and Ladder: yards from the pin. Fairway: fairway width
  monitor: boolean;
  balls?: number;    // test length; absent = the test's full length
}

export interface TestAttempt extends TestConfig {
  id: string;
  completedAt: string;
  shots: TestShot[];
  hits: number;
  total: number;
}

export interface TestDef {
  id: TestId;
  name: string;
  focus: string;   // short label: what it measures
  blurb: string;
  balls: number;     // full (default) length
  lengths: number[]; // lengths a golfer can pick, shortest first
  passPct: number; // share of balls that must be "in" to pass
  results: ShotResult[];
}

// ─── Tests ────────────────────────────────────────────────────────────────────

export const LADDER_RUNGS = 5;
export const LADDER_BALLS_PER_RUNG = 4;
export const SET_SIZE = 10;

export const TESTS: TestDef[] = [
  {
    id: "stock",
    name: "Stock Club Test",
    focus: "Dispersion",
    blurb: "30 balls, one club, one target. How many finish inside your window?",
    balls: 30,
    lengths: [10, 20, 30],
    passPct: 0.7,
    results: ["in", "left", "right", "short", "long"],
  },
  {
    id: "ladder",
    name: "Distance Ladder",
    focus: "Carry control",
    blurb: "Wedges at 5 targets, 4 balls each. Land every rung inside the window.",
    balls: LADDER_RUNGS * LADDER_BALLS_PER_RUNG,
    lengths: [LADDER_RUNGS * 2, LADDER_RUNGS * LADDER_BALLS_PER_RUNG],
    passPct: 0.6,
    results: ["in", "left", "right", "short", "long"],
  },
  {
    id: "fairway",
    name: "Fairway Finder",
    focus: "Tee shots",
    blurb: "20 tee shots into a fairway you pick. Count the ones that stay in it.",
    balls: 20,
    lengths: [10, 20],
    passPct: 0.6,
    results: ["in", "left", "right"],
  },
];

export function testDef(id: TestId): TestDef {
  return TESTS.find((t) => t.id === id) ?? TESTS[0];
}

// Same percentage at every length: Stock is 7/10, 14/20, 21/30. Rounded
// before ceil so float noise (0.7 * 10 = 7.0000000001) can't add a ball.
export function passMark(def: TestDef, balls = def.balls): number {
  return Math.ceil(Math.round(balls * def.passPct * 1000) / 1000);
}

// How many balls this test runs. Saved attempts carry it as `total`.
export function ballsFor(config: Pick<TestConfig, "testId" | "balls">): number {
  const def = testDef(config.testId);
  return config.balls && def.lengths.includes(config.balls) ? config.balls : def.balls;
}

// Distance Ladder: balls on each of the 5 rungs (2 or 4)
export function ballsPerRung(config: Pick<TestConfig, "testId" | "balls">): number {
  return Math.max(1, Math.round(ballsFor(config) / LADDER_RUNGS));
}

export function isFullLength(a: { testId: TestId; total: number }): boolean {
  return a.total >= testDef(a.testId).balls;
}

// Club number from a free-text name ("7 Iron", "7i") for window defaults
function ironNumber(name: string): number | null {
  const m = name.toLowerCase().match(/\b(\d{1,2})\s*-?\s*(i|iron)\b/);
  return m ? Number(m[1]) : null;
}

// Default window by club: tight for wedges, wider as clubs get longer.
// Fairway Finder uses a fairway width instead.
export function defaultWindow(testId: TestId, club: { name: string; type: string }): number {
  if (testId === "fairway") return 30;
  if (testId === "ladder") return 5;
  if (club.type === "wedge") return 5;
  if (club.type === "iron") {
    const n = ironNumber(club.name);
    if (n !== null && n >= 8) return 7;
    if (n !== null && n <= 4) return 15;
    return 10;
  }
  return 15; // hybrids, woods, driver
}

export function windowLabel(testId: TestId, window: number): string {
  return testId === "fairway" ? `${window} yd fairway` : `Within ${window} yds`;
}

// Carry target for each ball: Ladder climbs one rung every 4 balls
export function targetFor(config: TestConfig, ballIdx: number): number | null {
  if (config.testId === "fairway") return null;
  if (config.testId === "ladder") {
    const rung = Math.min(LADDER_RUNGS - 1, Math.floor(ballIdx / ballsPerRung(config)));
    return (config.target ?? 50) + rung * (config.step ?? 10);
  }
  return config.target;
}

export function ladderRungs(config: Pick<TestConfig, "target" | "step">): number[] {
  return Array.from({ length: LADDER_RUNGS }, (_, i) => (config.target ?? 50) + i * (config.step ?? 10));
}

// ─── Monitor entry ────────────────────────────────────────────────────────────

// A monitor shot is "in" when it finishes within the window of the pin
// (straight-line distance from carry error and offline). A miss is named by
// whichever is bigger: the line (left / right) or the distance (short / long).
// Fairway Finder only looks at offline against half the fairway width.
export function classifyMonitorShot(
  testId: TestId,
  target: number | null,
  window: number,
  carry: number | undefined,
  offline: number | undefined,
): ShotResult {
  const off = offline ?? 0;
  if (testId === "fairway" || target === null || carry === undefined) {
    if (Math.abs(off) <= window / 2) return "in";
    return off < 0 ? "left" : "right";
  }
  const err = carry - target;
  if (insideCircle(err, off, window)) return "in";
  if (Math.abs(off) > Math.abs(err)) return off < 0 ? "left" : "right";
  return err < 0 ? "short" : "long";
}

// A ball exactly on the line is in. The tiny allowance covers decimals like
// 151.4 - 150, which computes to a hair over 1.4.
export function insideCircle(err: number, off: number, radius: number): boolean {
  return Math.hypot(err, off) <= radius + 1e-6;
}

// Both parts of a miss around a circle: distance (short / long) and line
// (left / right). A part counts once it is at least half the circle, so
// 12 right and 0.2 short is only right. A miss always has at least one part.
export function circleMiss(err: number, off: number, radius: number): MissPart[] {
  if (insideCircle(err, off, radius)) return [];
  const parts: MissPart[] = [];
  if (Math.abs(err) >= radius / 2) parts.push(err < 0 ? "short" : "long");
  if (Math.abs(off) >= radius / 2) parts.push(off < 0 ? "left" : "right");
  return parts;
}

// "Short and left"
export function missLabel(parts: MissPart[]): string {
  const s = parts.join(" and ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// A test's shots with both miss parts filled in, worked out from the carry and
// offline on monitor balls saved before `miss` was. Tapped balls have one.
export function attemptShots(a: Pick<TestAttempt, "testId" | "window" | "shots">): TestShot[] {
  if (a.testId === "fairway") return a.shots;
  return a.shots.map((s) => {
    if (s.miss || s.result === "in" || s.target === null || s.carry === undefined) return s;
    const miss = circleMiss(s.carry - s.target, s.offline ?? 0, a.window);
    return miss.length ? { ...s, miss } : s;
  });
}

// ─── Summaries ────────────────────────────────────────────────────────────────

export interface TestSummary {
  hits: number;
  total: number;
  pct: number; // 0-100
  // Balls that missed each way. A ball that was short and left counts in both,
  // so these can add up to more than total - hits.
  misses: Record<MissPart, number>;
  pairs: Record<string, number>; // balls that missed two ways: "short and left"
  sets: { hits: number; total: number }[];
  // Monitor only: carry error against each ball's target (yards)
  carryBias?: number;   // average; negative = short
  carrySpread?: number; // standard deviation
  offlineSpread?: number; // standard deviation of offline yards
  avgCarry?: number;    // Stock and Fairway only (one target)
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarize(shots: TestShot[], testId?: TestId): TestSummary {
  const hits = shots.filter((s) => s.result === "in").length;
  const misses = { left: 0, right: 0, short: 0, long: 0 };
  const pairs: Record<string, number> = {};
  for (const s of shots) {
    if (s.result === "in") continue;
    const parts = s.miss?.length ? s.miss : [s.result];
    for (const p of parts) misses[p]++;
    if (parts.length === 2) pairs[parts.join(" and ")] = (pairs[parts.join(" and ")] ?? 0) + 1;
  }

  const sets: TestSummary["sets"] = [];
  for (let i = 0; i < shots.length; i += SET_SIZE) {
    const chunk = shots.slice(i, i + SET_SIZE);
    sets.push({ hits: chunk.filter((s) => s.result === "in").length, total: chunk.length });
  }

  const summary: TestSummary = {
    hits,
    total: shots.length,
    pct: shots.length ? Math.round((hits / shots.length) * 100) : 0,
    misses,
    pairs,
    sets,
  };

  const withCarry = shots.filter((s) => s.carry !== undefined);
  if (withCarry.length >= 2) {
    const errs = withCarry.filter((s) => s.target !== null).map((s) => s.carry! - s.target!);
    if (errs.length >= 2) {
      summary.carryBias = round1(mean(errs));
      summary.carrySpread = round1(sd(errs));
    } else {
      summary.carrySpread = round1(sd(withCarry.map((s) => s.carry!)));
    }
    if (testId !== "ladder") summary.avgCarry = round1(mean(withCarry.map((s) => s.carry!)));
  }
  const withOffline = shots.filter((s) => s.offline !== undefined);
  if (withOffline.length >= 2 && withOffline.some((s) => s.offline !== 0)) summary.offlineSpread = round1(sd(withOffline.map((s) => s.offline!)));

  return summary;
}

export const RESULT_LABELS: Record<ShotResult, string> = {
  in: "In", left: "Left", right: "Right", short: "Short", long: "Long",
};

type MissCounts = Pick<TestSummary, "misses" | "pairs" | "hits" | "total">;

function topMiss(s: MissCounts): [MissPart, number] {
  return (Object.entries(s.misses) as [MissPart, number][]).sort((a, b) => b[1] - a[1])[0];
}

// "Most misses were short and left (7 of 13)." or "Most misses went right
// (9 of 13)." once there are enough misses to say so
export function missPattern(s: MissCounts): string | null {
  const missed = s.total - s.hits;
  if (missed < 3) return null;
  const pair = Object.entries(s.pairs).sort((a, b) => b[1] - a[1])[0];
  if (pair && pair[1] / missed >= 0.5) return `Most misses were ${pair[0]} (${pair[1]} of ${missed}).`;
  const [dir, n] = topMiss(s);
  if (n / missed < 0.5) return "Your misses are spread around. No single pattern yet.";
  return `Most misses went ${dir} (${n} of ${missed}).`;
}

// Explains counts that add up to more than the balls missed.
export function missNote(s: MissCounts): string | null {
  return Object.keys(s.pairs).length ? "A ball that missed two ways counts in both." : null;
}

// One line on what to work on, from the miss pattern
export function missTip(s: MissCounts): string | null {
  const missed = s.total - s.hits;
  if (missed < 3) return null;
  const [dir, n] = topMiss(s);
  if (n / missed < 0.5) return null;
  switch (dir) {
    case "left":
    case "right":
      return "Lay a club on the ground for alignment and check your start line before blaming the swing.";
    case "short":
      return "Club up or make a fuller turn. Most amateurs miss short, so aim for the back half.";
    case "long":
      return "Your carry is longer than your number. Re-check your yardage or take a smoother swing.";
  }
}

export function attemptKey(a: Pick<TestConfig, "testId" | "club">): string {
  return a.testId === "ladder" ? "ladder" : `${a.testId}:${a.club}`;
}

// ─── Active run (survives a reload mid-test) ─────────────────────────────────

const RUN_KEY = "range-rat:active-test";

export interface ActiveRun {
  config: TestConfig;
  shots: TestShot[];
}

export function loadActiveRun(): ActiveRun | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    return raw ? (JSON.parse(raw) as ActiveRun) : null;
  } catch { return null; }
}

export function saveActiveRun(run: ActiveRun): void {
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch {}
}

export function clearActiveRun(): void {
  try { localStorage.removeItem(RUN_KEY); } catch {}
}

// ─── Storage ──────────────────────────────────────────────────────────────────

// Attempts live in the database (test_attempts) with a per-user copy in
// localStorage so the lobby renders instantly and works offline.
const STORAGE_KEY = "range-rat:test-attempts";

function storageKey(): string {
  let uid = "";
  try { uid = localStorage.getItem("rangeRat_profile_uid") ?? ""; } catch {}
  return `${STORAGE_KEY}:${uid}`;
}

export function loadTestAttempts(): TestAttempt[] {
  try { return JSON.parse(localStorage.getItem(storageKey()) ?? "[]") as TestAttempt[]; }
  catch { return []; }
}

function writeLocal(attempts: TestAttempt[]): void {
  try { localStorage.setItem(storageKey(), JSON.stringify(attempts)); } catch {}
}

export function saveTestAttempt(attempt: TestAttempt): void {
  writeLocal([...loadTestAttempts().filter((a) => a.id !== attempt.id), attempt]);
  import("./db")
    .then(({ insertTestAttempts }) => insertTestAttempts([attempt]))
    .catch(() => {}); // stays local; syncTestAttempts uploads it later
}

// Merge the database copy with this browser's copy and upload anything only
// stored here. Falls back to the local copy on any failure (e.g. the
// test_attempts migration hasn't run yet).
export async function syncTestAttempts(): Promise<TestAttempt[]> {
  const local = loadTestAttempts();
  try {
    const { fetchTestAttempts, insertTestAttempts } = await import("./db");
    const remote = await fetchTestAttempts();
    const remoteIds = new Set(remote.map((a) => a.id));
    const localOnly = local.filter((a) => !remoteIds.has(a.id));
    await insertTestAttempts(localOnly);
    const merged = [...remote, ...localOnly].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    writeLocal(merged);
    return merged;
  } catch {
    return local;
  }
}

export function newAttemptId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}
