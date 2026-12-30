import type { PracticeBlock } from "./practicePlan";
import { FINAL_TEST, FINAL_TEST_ID } from "./drills";
import { setsOf, shortTitle, passBalls } from "./shortGame";
import type { PracticeArea } from "./areas";
import { alignShots, isSimBlock, parseSimShots, type BlockShots, type SimShot } from "./simShots";

// Scored blocks in custom sessions. While a block runs, each tap is kept in
// order as a string ("h" for a hit, "m" for a miss) so Undo can drop the last
// one. Results live on the active run, keyed by block id. A typed score
// (Checklist mode) is stored the same way: hits as "h", the rest as "m".

export type BlockTaps = Record<string, string>;

export function tapsForScore(hits: number, balls: number): string {
  const h = Math.max(0, Math.min(balls, Math.round(hits)));
  return "h".repeat(h) + "m".repeat(Math.max(0, balls - h));
}

export interface BlockTally {
  hits: number;
  misses: number;
  balls: number;
  need: number;
  // Decided only once every ball is tapped, so every ball gets played and
  // recorded. Until then the block is open.
  status: "open" | "passed" | "missed";
  done: boolean; // no more taps: every ball counted, or the streak reached
  // Streak blocks (pressure test): `hits` is the current run, `best` the
  // longest run, `putts` every ball tapped. A miss starts the run over.
  best?: number;
  putts?: number;
}

const holed = (t: string) => [...t].filter((c) => c === "h").length;

function runs(t: string): { current: number; best: number } {
  let current = 0, best = 0;
  for (const c of t) {
    current = c === "h" ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best };
}

export function tallyOf(block: PracticeBlock, taps: string | undefined): BlockTally | null {
  if (!block.score) return null;
  const t = taps ?? "";
  const balls = Math.max(1, block.balls);
  const need = Math.min(Math.max(1, block.score.need), balls);
  if (block.score.streak) {
    const { current, best } = runs(t);
    const misses = t.length - [...t].filter((c) => c === "h").length;
    const passedRun = best >= need;
    return {
      hits: Math.min(current, need), misses, balls: need, need,
      status: passedRun ? "passed" : "open",
      done: passedRun,
      best: Math.min(best, need),
      putts: t.length,
    };
  }
  // Ladder: every run up the ladder is its own score, and the best one counts.
  if (block.short?.ladder) {
    const size = passBalls(block);
    const pass = Math.min(need, size);
    let best = "";
    for (let i = 0; i < t.length; i += size) {
      const run = t.slice(i, i + size);
      if (holed(run) > holed(best) || (holed(run) === holed(best) && run.length > best.length)) best = run;
    }
    const hits = holed(best);
    const done = t.length >= balls;
    return {
      hits, misses: best.length - hits, balls: size, need: pass,
      status: !done ? "open" : hits >= pass ? "passed" : "missed",
      done,
    };
  }
  const hits = holed(t);
  const misses = t.length - hits;
  const done = hits + misses >= balls;
  const status = !done ? "open" : hits >= need ? "passed" : "missed";
  return { hits, misses, balls, need, status, done };
}

// Balls a finished block took. In a row can take more than its count.
export function ballsIn(b: PracticeBlock, taps: BlockTaps | undefined): number {
  return (b.score?.streak && taps?.[b.id]?.length) || b.balls;
}

// What was hit when a session stops, finished blocks or not.
export interface HitSoFar {
  doneIds: string[];               // finished blocks
  partial: Record<string, number>; // unfinished blocks: balls already hit
  balls: number;
}

// Balls hit so far. `done` holds the blocks moved past (Guided) or checked off
// (Checklist); a block that isn't in it keeps the balls tapped on it. `current`
// is the block on screen in Guided: it counts what was tapped, or `balls` typed
// in the End pop up for a block with no taps to read.
export function hitSoFar(
  blocks: PracticeBlock[],
  done: Set<string>,
  taps: BlockTaps | undefined,
  current?: { id: string; balls?: number },
): HitSoFar {
  const out: HitSoFar = { doneIds: [], partial: {}, balls: 0 };
  for (const b of blocks) {
    const t = taps?.[b.id] ?? "";
    const tally = tallyOf(b, t);
    const onScreen = current?.id === b.id;
    let finished = done.has(b.id);
    const bySet = setsOf(b).length > 0;
    let hit = tally ? t.length : b.random || bySet ? [...t].filter((c) => c === "s").length : 0;
    // Guided: every ball tapped finishes a block even before Next, and the
    // block on screen goes by its taps, also after a Back.
    // A block with sets is done once every set is in, or when it was checked
    // off. One that was skipped is in neither.
    if (bySet) finished = finished || (!!current && hit >= b.balls);
    else if (current && tally) finished = tally.done || (finished && !onScreen);
    else if (onScreen && !b.random && b.unit === "balls") {
      hit = current?.balls ?? (finished ? b.balls : 0);
      finished = hit >= b.balls;
    }
    if (finished) {
      out.doneIds.push(b.id);
      if (b.unit === "balls") out.balls += ballsIn(b, taps);
    } else if (hit > 0 && b.unit === "balls" && !(tally?.done) && !(bySet && hit >= b.balls)) {
      out.partial[b.id] = hit;
      out.balls += hit;
    }
  }
  return out;
}

// Name of a block in results: the club, or "6 ft putt" for a putting block.
export function blockLabel(b: PracticeBlock): string {
  return b.short ? shortTitle(b.short, b.score) : b.club;
}

// What a block saves. Streak blocks save the longest run as hits.
export function savedScoreOf(b: PracticeBlock, t: BlockTally): SavedBlockScore {
  return {
    club: blockLabel(b),
    cue: b.cue,
    ...(b.score?.target ? { target: b.score.target } : {}),
    hits: t.best ?? t.hits,
    misses: t.misses,
    need: t.need,
    balls: t.balls,
    ...(t.putts !== undefined ? { putts: t.putts } : {}),
    ...(b.id === FINAL_TEST_ID ? { final: true as const } : {}),
  };
}

// One scored block's result as saved with the session (sessions.block_scores).
export interface SavedBlockScore {
  club: string;
  cue: string;
  target?: string;
  hits: number;
  misses: number;
  need: number;
  balls: number;
  putts?: number; // streak blocks: every putt it took
  final?: true;   // the final test on a Standard session
  // Sim mode: every logged ball (target, carry, offline, result), kept for
  // stats over time. Fewer than the block's balls when some were hit in
  // Range mode; hits and misses above always count every ball.
  sim?: SimShot[];
}

export interface SavedBlockScores {
  source?: string; // the saved session (favorite) id it was run from
  mode?: "sim";    // at least one ball logged in Sim mode (numbers typed by hand)
  blocks: SavedBlockScore[];
  // Balls from putting and chipping blocks in this session (saved from
  // 2026-12-09), so Profile can split Balls hit into range, putting and
  // chipping. The session's total_balls still includes them.
  shortBalls?: ShortBalls;
}

export interface ShortBalls {
  putt?: number;
  chip?: number;
}

// Where a session is saved: all putts is putting, all chips is chipping, and
// anything with full swings (or a mix) stays with the range.
export function areaOfBlocks(blocks: PracticeBlock[]): PracticeArea {
  const kind = blocks[0]?.short?.kind;
  if (!kind || blocks.some((b) => b.short?.kind !== kind)) return "range";
  return kind === "putt" ? "putting" : "chipping";
}

// Putting and chipping balls in the blocks a golfer finished, or undefined.
export function shortBallsOf(blocks: PracticeBlock[]): ShortBalls | undefined {
  let putt = 0, chip = 0;
  for (const b of blocks) {
    if (!b.short || b.unit !== "balls") continue;
    if (b.short.kind === "putt") putt += b.balls;
    else chip += b.balls;
  }
  if (!putt && !chip) return undefined;
  return { ...(putt ? { putt } : {}), ...(chip ? { chip } : {}) };
}

export function passed(b: SavedBlockScore): boolean {
  return b.hits >= b.need;
}

// Scored blocks the golfer actually tapped, in run order. A scored block left
// untouched (skipped with Next) doesn't count toward "Passed X of Y".
// Balls logged in Sim mode are added; Range balls in the same block only count
// as hits and misses (a score typed in Checklist mode has no logged balls).
export function scoredResults(blocks: PracticeBlock[], taps: BlockTaps | undefined, shots?: BlockShots): SavedBlockScore[] {
  const out: SavedBlockScore[] = [];
  for (const b of blocks) {
    const tapped = taps?.[b.id] ?? "";
    const t = tallyOf(b, tapped);
    if (!t || (t.putts ?? t.hits + t.misses) === 0) continue;
    const sim = isSimBlock(b)
      ? alignShots(shots?.[b.id], tapped.length).filter((s): s is SimShot => s !== null)
      : [];
    out.push({ ...savedScoreOf(b, t), ...(sim.length ? { sim } : {}) });
  }
  return out;
}

// Last and best on the final test with this club, from finished tests only.
// `runs` is newest first.
export function finalTestHistory(runs: { scores: SavedBlockScores }[], club: string): { last: number; best: number } | null {
  const hits = runs
    .flatMap((r) => r.scores.blocks)
    .filter((b) => b.final && b.club === club && b.hits + b.misses >= FINAL_TEST.balls)
    .map((b) => b.hits);
  return hits.length ? { last: hits[0], best: Math.max(...hits) } : null;
}

// Balls a result is out of: the whole block, or what was hit when it ended early.
export function ballsPlayed(b: SavedBlockScore): number {
  return b.putts === undefined ? Math.min(b.balls, b.hits + b.misses) : b.balls;
}

// Stopped before the last ball, without reaching the pass mark.
export function endedEarly(b: SavedBlockScore): boolean {
  return !passed(b) && b.putts === undefined && b.hits + b.misses < b.balls;
}

// "Scored shots: 14 of 20 · 70%": hits over balls across every scored block
// (a one shot block counts as 1 ball). A block ended early counts the balls hit.
export function scoredShotsLine(blocks: SavedBlockScore[]): string {
  const hits = blocks.reduce((n, b) => n + b.hits, 0);
  const balls = blocks.reduce((n, b) => n + ballsPlayed(b), 0);
  const pct = balls ? Math.round((hits / balls) * 100) : 0;
  return `Scored shots: ${hits} of ${balls} · ${pct}%`;
}

// Balls tapped or logged across the scored blocks.
export function ballsScored(blocks: SavedBlockScore[]): number {
  return blocks.reduce((n, b) => n + (b.putts ?? b.hits + b.misses), 0);
}

// "Holed 14 of 20" across the putting blocks scored on makes (not lag or
// pressure blocks), or null when there are none.
export function holedLine(blocks: SavedBlockScore[]): string | null {
  const putts = blocks.filter((b) => / ft putt$/.test(b.club) && b.putts === undefined);
  if (putts.length === 0) return null;
  const hits = putts.reduce((n, b) => n + b.hits, 0);
  const balls = putts.reduce((n, b) => n + ballsPlayed(b), 0);
  return `Holed ${hits} of ${balls}`;
}

export function passLine(blocks: SavedBlockScore[]): string {
  const n = blocks.filter(passed).length;
  return `Passed ${n} of ${blocks.length} scored block${blocks.length === 1 ? "" : "s"}`;
}

// Read back from the database; anything malformed is dropped.
export function parseSavedScores(raw: unknown): SavedBlockScores | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.blocks)) return undefined;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  const blocks = r.blocks
    .map((x): SavedBlockScore | null => {
      if (!x || typeof x !== "object") return null;
      const b = x as Record<string, unknown>;
      const hits = num(b.hits), misses = num(b.misses), need = num(b.need), balls = num(b.balls);
      if (![hits, misses, need, balls].every((n) => n >= 0) || need < 1) return null;
      return {
        club: typeof b.club === "string" ? b.club : "",
        cue: typeof b.cue === "string" ? b.cue : "",
        ...(typeof b.target === "string" && b.target ? { target: b.target } : {}),
        hits, misses, need, balls,
        ...(num(b.putts) >= 0 ? { putts: num(b.putts) } : {}),
        ...(b.final === true ? { final: true as const } : {}),
        ...(parseSimShots(b.sim) ? { sim: parseSimShots(b.sim) } : {}),
      };
    })
    .filter((b): b is SavedBlockScore => b !== null);
  const sb = r.shortBalls && typeof r.shortBalls === "object" ? (r.shortBalls as Record<string, unknown>) : null;
  const putt = sb ? num(sb.putt) : NaN, chip = sb ? num(sb.chip) : NaN;
  const shortBalls: ShortBalls | undefined = putt > 0 || chip > 0
    ? { ...(putt > 0 ? { putt } : {}), ...(chip > 0 ? { chip } : {}) }
    : undefined;
  if (blocks.length === 0 && !shortBalls) return undefined;
  return {
    ...(typeof r.source === "string" ? { source: r.source } : {}),
    ...(r.mode === "sim" ? { mode: "sim" as const } : {}),
    blocks,
    ...(shortBalls ? { shortBalls } : {}),
  };
}
