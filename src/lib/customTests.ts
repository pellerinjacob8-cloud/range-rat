import type { SessionDrill } from "./drills";
import { drillsToBlocks, type PracticeBlock } from "./practicePlan";
import { passed, tallyOf, type BlockTaps, type SavedBlockScore } from "./blockScores";

// Build a test: a custom session where every block is scored. Lives on the
// Test tab, not in My Sessions. Pass means every block passed. Free accounts
// can build FREE_TEST_LIMIT tests (tests received from a link don't count);
// Pro is unlimited. Taking tests, last and best are free; trends are Pro.

export const FREE_TEST_LIMIT = 1;

export interface CustomTest {
  id: string;            // test-... when built here, shared-<code> when it came from a link
  name: string;
  blocks: SessionDrill[]; // same rows as custom sessions, every one with a score
  createdAt: number;
  sharedBy?: string;     // sender's first name for a test from a link
}

export interface CustomTestAttempt {
  id: string;
  testId: string;
  name: string;
  completedAt: string;
  blocks: SavedBlockScore[]; // every block in the test, in order
  hits: number;
  total: number;
}

export function newTestId(): string {
  return `test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function sharedTestId(code: string): string {
  return `shared-${code}`;
}

export function isOwnTest(t: CustomTest): boolean {
  return !t.id.startsWith("shared-");
}

export function atFreeTestLimit(tests: CustomTest[]): boolean {
  return tests.filter(isOwnTest).length >= FREE_TEST_LIMIT;
}

export function defaultNeed(balls: number): number {
  return Math.max(1, Math.ceil(balls * 0.7));
}

// Runner blocks for a test. Any block missing a score (shouldn't happen)
// gets the default 70% pass mark so every block counts.
export function testBlocks(drills: SessionDrill[]): PracticeBlock[] {
  return drillsToBlocks(drills).map((b) => (b.score ? b : { ...b, score: { need: defaultNeed(b.balls) } }));
}

export function testBalls(t: CustomTest): number {
  return t.blocks.reduce((s, b) => s + (b.balls || 0), 0);
}

// Every block counts. One that was never tapped (or ended early) is 0 hits.
export function attemptResults(blocks: PracticeBlock[], taps: BlockTaps | undefined): SavedBlockScore[] {
  return blocks.map((b) => {
    const t = tallyOf(b, taps?.[b.id])!;
    return {
      club: b.club,
      cue: b.cue,
      ...(b.score?.target ? { target: b.score.target } : {}),
      hits: t.hits,
      misses: t.misses,
      need: t.need,
      balls: t.balls,
    };
  });
}

export function passedAll(a: Pick<CustomTestAttempt, "blocks">): boolean {
  return a.blocks.length > 0 && a.blocks.every(passed);
}

export function blocksPassed(a: Pick<CustomTestAttempt, "blocks">): number {
  return a.blocks.filter(passed).length;
}

export function pctOf(a: Pick<CustomTestAttempt, "hits" | "total">): number {
  return a.total ? Math.round((a.hits / a.total) * 100) : 0;
}

// Best: passed every block first, then blocks passed, then hits.
export function bestOf(list: CustomTestAttempt[]): CustomTestAttempt | null {
  const rank = (a: CustomTestAttempt) => (passedAll(a) ? 1e6 : 0) + blocksPassed(a) * 1e3 + a.hits;
  return list.reduce<CustomTestAttempt | null>((b, a) => (!b || rank(a) > rank(b) ? a : b), null);
}

// Challenge score from a share link: "24-30" (hits-total)
export function parseChallengeScore(s: unknown): { hits: number; total: number } | null {
  if (typeof s !== "string") return null;
  const m = s.match(/^(\d{1,3})-(\d{1,3})$/);
  if (!m) return null;
  const hits = Number(m[1]), total = Number(m[2]);
  return total >= 1 && hits <= total ? { hits, total } : null;
}

// ─── Local copies (per account) ──────────────────────────────────────────────

function uid(): string {
  try { return localStorage.getItem("rangeRat_profile_uid") ?? ""; } catch { return ""; }
}

const TESTS_KEY = "range-rat:custom-tests";
const ATTEMPTS_KEY = "range-rat:custom-test-attempts";

function readLocal<T>(key: string): T[] {
  try { return JSON.parse(localStorage.getItem(`${key}:${uid()}`) ?? "[]") as T[]; }
  catch { return []; }
}

function writeLocal<T>(key: string, list: T[]): void {
  try { localStorage.setItem(`${key}:${uid()}`, JSON.stringify(list)); } catch {}
}

export function loadCustomTests(): CustomTest[] {
  return readLocal<CustomTest>(TESTS_KEY);
}

export function loadCustomTestAttempts(): CustomTestAttempt[] {
  return readLocal<CustomTestAttempt>(ATTEMPTS_KEY);
}

// Definitions need the database: a save waits for it and throws on failure,
// so the builder keeps the golfer's work.
export async function saveCustomTest(t: CustomTest): Promise<void> {
  const { upsertCustomTest } = await import("./db");
  await upsertCustomTest(t);
  writeLocal(TESTS_KEY, [...loadCustomTests().filter((x) => x.id !== t.id), t]);
}

export async function removeCustomTest(id: string): Promise<void> {
  const { deleteCustomTest } = await import("./db");
  await deleteCustomTest(id);
  writeLocal(TESTS_KEY, loadCustomTests().filter((x) => x.id !== id));
}

export async function syncCustomTests(): Promise<CustomTest[]> {
  try {
    const { fetchCustomTests } = await import("./db");
    const remote = await fetchCustomTests();
    writeLocal(TESTS_KEY, remote);
    return remote;
  } catch {
    return loadCustomTests();
  }
}

// Results save locally right away and upload in the background; anything
// that didn't upload goes up on the next sync (same as the other tests).
export function saveCustomTestAttempt(a: CustomTestAttempt): void {
  writeLocal(ATTEMPTS_KEY, [...loadCustomTestAttempts().filter((x) => x.id !== a.id), a]);
  import("./db").then(({ insertCustomTestAttempts }) => insertCustomTestAttempts([a])).catch(() => {});
}

export async function syncCustomTestAttempts(): Promise<CustomTestAttempt[]> {
  const local = loadCustomTestAttempts();
  try {
    const { fetchCustomTestAttempts, insertCustomTestAttempts } = await import("./db");
    const remote = await fetchCustomTestAttempts();
    const ids = new Set(remote.map((a) => a.id));
    const localOnly = local.filter((a) => !ids.has(a.id));
    await insertCustomTestAttempts(localOnly);
    const merged = [...remote, ...localOnly].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    writeLocal(ATTEMPTS_KEY, merged);
    return merged;
  } catch {
    return local;
  }
}

// ─── Active run (survives a reload mid-test) ─────────────────────────────────

const RUN_KEY = "range-rat:active-custom-test";

export interface CustomRun {
  testId: string;
  name: string;
  blocks: PracticeBlock[];
  index: number;
  taps: BlockTaps;
  checked?: string[]; // Checklist mode: blocks checked off
  challenge?: { sender: string; hits: number; total: number }; // from a share link
  shareCode?: string;
}

export function loadCustomRun(): CustomRun | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    const run = raw ? (JSON.parse(raw) as CustomRun) : null;
    return run?.blocks?.length ? run : null;
  } catch { return null; }
}

export function saveCustomRun(run: CustomRun): void {
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch {}
}

export function clearCustomRun(): void {
  try { localStorage.removeItem(RUN_KEY); } catch {}
}
