import type { TimeAvailable } from "./drills";

// Train -> Measure -> Move. Fixed distance ladders (same for every user, so
// sessions are comparable week to week and player to player), grouped into
// stations. Each station is always SETS_PER_STATION scored sets of the same
// putt, repeated, before moving to the next distance.
//
// Stations are ranges ("6-8 ft"), not a single exact number: nobody can pace
// off an exact distance on a practice green without a tool, and a range
// still repeats the same station every time the session is run.

export type PuttCategory = "short" | "medium" | "long";
export type PuttingMode = "short" | "medium" | "long" | "mixed" | "complete";
export type StationBreak = "straight" | "lr" | "rl";

export interface PuttStation {
  minFt: number;
  maxFt: number;
  category: PuttCategory;
  brk?: StationBreak; // older saved runs have none (read as straight)
}

// Reworked 2026-12-06: every station is a different putt (distance and
// break), so no two in a row feel the same. Nothing past 40 ft, and most
// stations sit inside 25 ft, where amateurs lose the most strokes.
type Rung = [number, number, StationBreak];
const SHORT_LADDER: Rung[]  = [[3, 4, "straight"], [4, 6, "lr"], [5, 7, "rl"]];
const MEDIUM_LADDER: Rung[] = [[8, 10, "straight"], [10, 13, "rl"], [13, 16, "lr"], [17, 22, "straight"]];
const LONG_LADDER: Rung[]   = [[22, 27, "straight"], [27, 32, "lr"], [32, 36, "rl"], [36, 40, "straight"]];

// Long putts aren't judged by makes; judged by finishing inside this radius.
export const LONG_TARGET_FT = 3;

// Two sets per station (was three): the third set of the same putt was the
// part that felt repetitive.
export const SETS_PER_STATION = 2;
const MINUTES_PER_SET = 2; // hit the set, retrieve, reset
export const MINUTES_PER_STATION = SETS_PER_STATION * MINUTES_PER_SET;

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function toStations(ladder: Rung[], category: PuttCategory): PuttStation[] {
  return ladder.map(([minFt, maxFt, brk]) => ({ minFt, maxFt, category, brk }));
}

// The full ladder for a mode. Called again (not memoized) so "mixed" can
// reshuffle on every lap of an unlimited session for game-like variability.
export function buildLadder(mode: PuttingMode): PuttStation[] {
  const short = toStations(SHORT_LADDER, "short");
  const medium = toStations(MEDIUM_LADDER, "medium");
  const long = toStations(LONG_LADDER, "long");
  switch (mode) {
    case "short": return short;
    case "medium": return medium;
    case "long": return long;
    case "complete": return [...short, ...medium, ...long];
    case "mixed": return shuffle([...short, ...medium, ...long]);
  }
}

export function stationLabel(station: PuttStation): string {
  return `${station.minFt}-${station.maxFt} ft`;
}

export function stationBreakLabel(station: PuttStation): string {
  return station.brk === "lr" ? "Breaks left to right" : station.brk === "rl" ? "Breaks right to left" : "Straight putt";
}

// What to go find, then a short why and what good looks like. Fixed per
// station, so the same mode reads the same every run.
export function stationTip(station: PuttStation): string {
  const where = station.brk === "lr"
    ? "Find a putt that breaks left to right."
    : station.brk === "rl"
      ? "Find a putt that breaks right to left."
      : "Find a straight, flat putt.";
  if (station.category === "long") return `${where} Pace first. Get it inside ${LONG_TARGET_FT} ft.`;
  if (station.brk && station.brk !== "straight") return `${where} Pick a spot on the high side and start it there.`;
  return `${where} Square face, smooth tempo.`;
}

export function stationGuide(station: PuttStation): { why: string; good: string } {
  if (station.category === "long") {
    return {
      why: "Lag putts decide three putts. Pace matters more than the line.",
      good: `Every ball inside ${LONG_TARGET_FT} ft. Past the hole beats short.`,
    };
  }
  if (station.category === "medium") {
    return {
      why: "The scoring zone. Make a few and leave the rest close.",
      good: "Misses finish 12 to 18 inches past, on line.",
    };
  }
  return {
    why: "Short misses cost the most. These should feel automatic.",
    good: "Firm into the back of the cup. Same routine every ball.",
  };
}

// Set-level framing. Every set is scored identically; this is copy only,
// the final set gets a light pressure callout (Jacob's original brief liked
// the "last one counts" feel) without changing what's measured.
export function setPrompt(setNumber: number, isFinalSet: boolean): string | null {
  if (setNumber === 1) return "Feel it out. Find your pace.";
  if (isFinalSet) return "Last set. Make these count.";
  return "Same putt. Groove the stroke.";
}

export interface PuttingSessionConfig {
  mode: PuttingMode;
  ballCount: number;
  time: TimeAvailable | "unlimited";
}

// Initial station queue. Fixed time gets a soft target (time / minutes-per-
// station, minutes-per-station = SETS_PER_STATION * MINUTES_PER_SET), filled
// by going through the ladder again when there is time left. Unlimited gets the full ladder; the runner extends it
// with another buildLadder() call once it's exhausted (see the UI layer).
export function planStations(config: PuttingSessionConfig): PuttStation[] {
  const ladder = buildLadder(config.mode);
  if (config.time === "unlimited") return ladder;
  const target = Math.max(1, Math.round(config.time / MINUTES_PER_STATION));
  // More time than one pass through the putts: go around again.
  while (ladder.length < target) ladder.push(...buildLadder(config.mode));
  return ladder.slice(0, target);
}

export interface SetResult {
  minFt: number;
  maxFt: number;
  category: PuttCategory;
  setNumber: number; // 1..SETS_PER_STATION
  ballCount: number;
  makes: number; // long category: count that finished inside LONG_TARGET_FT
}

export interface StationResult {
  minFt: number;
  maxFt: number;
  category: PuttCategory;
  sets: SetResult[];
}

export interface Summary {
  attempts: number;
  makes: number;
  pct: number;
}

export function summarizeStation(sets: SetResult[]): Summary {
  const attempts = sets.reduce((s, x) => s + x.ballCount, 0);
  const makes = sets.reduce((s, x) => s + x.makes, 0);
  return { attempts, makes, pct: attempts > 0 ? Math.round((makes / attempts) * 100) : 0 };
}

export function summarizeSession(results: StationResult[]): Summary {
  const attempts = results.reduce((s, r) => s + r.sets.reduce((a, x) => a + x.ballCount, 0), 0);
  const makes = results.reduce((s, r) => s + r.sets.reduce((a, x) => a + x.makes, 0), 0);
  return { attempts, makes, pct: attempts > 0 ? Math.round((makes / attempts) * 100) : 0 };
}

export const PUTTING_MODES: { value: PuttingMode; label: string; blurb: string }[] = [
  { value: "short",    label: "Short Putting",     blurb: "3-7 ft · Straight and breaking knee-knockers" },
  { value: "medium",   label: "Medium Putting",    blurb: "8-22 ft · The scoring zone, with break" },
  { value: "long",     label: "Long Putting",      blurb: "22-40 ft · Lag it inside 3 ft" },
  { value: "mixed",    label: "Mixed Putting",     blurb: "Every station, random order" },
  { value: "complete", label: "Complete Practice", blurb: "Short to long, 11 different putts" },
];

export function categoryLabel(category: PuttCategory): string {
  return category === "short" ? "Short Putt" : category === "medium" ? "Medium Putt" : "Long Putt";
}
