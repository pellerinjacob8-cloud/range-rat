import type { SessionDrill, ShortSpec } from "./drills";
import type { CustomTest, CustomTestAttempt } from "./customTests";

// Putting tests and the Putting Combine. Built in, the same for everyone, so
// scores compare week to week and golfer to golfer. They run like a test a
// golfer builds (same runner, same results, saved to test_attempts as
// custom:<id>) but never count toward the free build limit. Taking them is
// free; trends over time are Pro.

export const PUTTING_COMBINE_ID = "putt-combine";

export interface BuiltInTest extends CustomTest {
  focus: string; // short label over the name
  blurb: string;
}

function putt(id: string, dist: number, balls: number, need: number, opts: { lag?: boolean; brk?: ShortSpec["brk"]; cue?: string; streak?: boolean } = {}): SessionDrill {
  const lag = !!opts.lag;
  return {
    id,
    club: "Putter",
    drillName: opts.cue ?? (lag ? "Speed first. Finish it inside 3 ft." : "Pick your line. Roll it in."),
    description: "",
    balls,
    unit: "balls",
    section: "Putting",
    short: { kind: "putt", dist, ...(opts.brk ? { brk: opts.brk } : {}) },
    score: { need, ...(lag ? { radius: 3 } : {}), ...(opts.streak ? { streak: true } : {}) },
  };
}

export const PUTTING_TESTS: BuiltInTest[] = [
  {
    id: "putt-make",
    name: "Make Test",
    focus: "Makes",
    blurb: "10 putts each from 3, 6 and 9 ft. How many drop?",
    createdAt: 0,
    blocks: [
      putt("make-3", 3, 10, 8),
      putt("make-6", 6, 10, 5),
      putt("make-9", 9, 10, 3),
    ],
  },
  {
    id: "putt-lag",
    name: "Lag Test",
    focus: "Speed",
    blurb: "10 putts each from 20, 30 and 40 ft. Count the ones that finish inside 3 ft.",
    createdAt: 0,
    blocks: [
      putt("lag-20", 20, 10, 7, { lag: true }),
      putt("lag-30", 30, 10, 6, { lag: true }),
      putt("lag-40", 40, 10, 5, { lag: true }),
    ],
  },
  {
    id: "putt-pressure",
    name: "Pressure Test",
    focus: "Pressure",
    blurb: "10 balls in a circle 3 ft from the hole. Make all 10 in a row. A miss starts it over.",
    createdAt: 0,
    blocks: [
      putt("circle-3", 3, 10, 10, {
        streak: true,
        cue: "Go around the circle. Every putt has a different break.",
      }),
    ],
  },
];

export const PUTTING_COMBINE: BuiltInTest = {
  id: PUTTING_COMBINE_ID,
  name: "Putting Combine",
  focus: "Benchmark",
  blurb: "30 putts from 3 to 40 ft. Makes up close, lags from long range. Scored out of 100.",
  createdAt: 0,
  blocks: [
    putt("pc-3", 3, 5, 4),
    putt("pc-6", 6, 5, 3, { brk: "lr" }),
    putt("pc-10", 10, 5, 2, { brk: "rl" }),
    putt("pc-20", 20, 5, 4, { lag: true }),
    putt("pc-30", 30, 5, 3, { lag: true, brk: "lr" }),
    putt("pc-40", 40, 5, 3, { lag: true }),
  ],
};

export const BUILT_IN_TESTS: BuiltInTest[] = [PUTTING_COMBINE, ...PUTTING_TESTS];

export function builtInTest(id: string): BuiltInTest | undefined {
  return BUILT_IN_TESTS.find((t) => t.id === id);
}

export function isBuiltIn(id: string): boolean {
  return !!builtInTest(id);
}

// Putting Combine score: share of putts that counted (made, or inside 3 ft
// on the lags), out of 100.
export function combineScore(a: Pick<CustomTestAttempt, "hits" | "total">): number {
  return a.total ? Math.round((a.hits / a.total) * 100) : 0;
}

// Pressure Test: putts it took to make 10 in a row, when it was finished.
export function pressurePutts(a: CustomTestAttempt): number | null {
  const b = a.blocks[0];
  return b && b.hits >= b.need && b.putts ? b.putts : null;
}
