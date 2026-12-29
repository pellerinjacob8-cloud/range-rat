import type { HandicapSnapshot, SavedSession } from "./db";
import type { TestAttempt } from "./tests";
import type { CombineAttempt } from "./combine";
import { testDef, loadTestAttempts } from "./tests";
import { loadCombineAttempts } from "./combine";
import { weekKey } from "./freeTaste";
import { passLine } from "./blockScores";
import { loadCustomTestAttempts, type CustomTestAttempt } from "./customTests";

// Weekly streak and golf calendar.
// A week (Monday to Sunday, Eastern) counts toward the streak when it has at
// least one activity: a range, putting or chipping session, a test, a
// Combine, or a logged round (a round logged after its week ended shows on
// the calendar but doesn't count). No grace weeks. The current week only breaks
// the streak once it ends without an activity.
// A session with fewer than 5 balls logged (an accidental start) doesn't count;
// ending early with 5 or more does.
// Calendar days are practice (sessions, tests, Combine), played (a logged
// round), or both.

export type ActivityKind = "practice" | "played";
export type DayKind = ActivityKind | "both";

export interface ActivityEvent {
  at: string;
  kind: ActivityKind;
  label: string;
  detail?: string;
  sim?: boolean; // a simulator round
  noStreak?: boolean; // a round backlogged into an earlier week: on the calendar, not the streak
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

const NY_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Eastern calendar day a moment falls on, as YYYY-MM-DD. */
export function dayKey(at: Date | string | number = Date.now()): string {
  const parts = Object.fromEntries(NY_DAY.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Year and month (0-11) of today in Eastern time. */
export function currentMonth(now: Date | number = Date.now()): { year: number; month: number } {
  const [y, m] = dayKey(now).split("-").map(Number);
  return { year: y, month: m - 1 };
}

export const MIN_ACTIVITY_BALLS = 5;

// Up and Down saves holes, not balls, and old timed sessions have no ball
// count, so both always count. api/email-cron.ts repeats this rule.
function sessionCounts(s: SavedSession): boolean {
  if ((s.filters?.goal ?? "").startsWith("chipping-updown")) return true;
  return !s.totalBalls || s.totalBalls >= MIN_ACTIVITY_BALLS;
}

function sessionEvent(s: SavedSession): ActivityEvent {
  const goal = s.filters?.goal ?? "";
  const scored = s.blockScores?.blocks.length ? passLine(s.blockScores.blocks).toLowerCase() : "";
  const withScore = (balls: string) => [balls, scored].filter(Boolean).join(", ") || undefined;
  if (s.area === "putting") {
    const detail = s.makes != null && s.attempts ? `${s.makes} of ${s.attempts} made` : withScore(`${s.totalBalls} putts`);
    return { at: s.completedAt, kind: "practice", label: "Putting", detail };
  }
  if (s.area === "chipping") {
    if (goal.startsWith("chipping-updown")) {
      return { at: s.completedAt, kind: "practice", label: "Up and Down", detail: s.attempts ? `${s.attempts} holes` : undefined };
    }
    const detail = s.makes != null && s.attempts ? `${s.makes} of ${s.attempts} inside` : withScore(s.totalBalls ? `${s.totalBalls} balls` : "");
    return { at: s.completedAt, kind: "practice", label: "Chipping", detail };
  }
  const balls = s.totalBalls ? `${s.totalBalls} balls` : "";
  return { at: s.completedAt, kind: "practice", label: "Range session", detail: withScore(balls) };
}

/** Every activity as one list, oldest first. */
export function buildEvents(input: {
  sessions: SavedSession[];
  tests: TestAttempt[];
  combine: CombineAttempt[];
  rounds: HandicapSnapshot[];
  customTests?: CustomTestAttempt[];
}): ActivityEvent[] {
  const events: ActivityEvent[] = [
    ...input.sessions.filter(sessionCounts).map(sessionEvent),
    ...input.tests.map((t): ActivityEvent => {
      let name = "Test";
      try { name = testDef(t.testId).name; } catch {}
      return { at: t.completedAt, kind: "practice", label: name, detail: `${t.hits} of ${t.total} in` };
    }),
    ...input.combine.map((c): ActivityEvent => ({ at: c.completedAt, kind: "practice", label: "Combine", detail: `Score ${c.overallScore}` })),
    ...(input.customTests ?? []).map((t): ActivityEvent => ({ at: t.completedAt, kind: "practice", label: t.name || "Your test", detail: `${t.hits} of ${t.total}` })),
    // Index updates are not rounds, so only rounds played count
    ...input.rounds
      .filter((r) => r.kind === "round")
      .map((r): ActivityEvent => ({
        at: r.recordedAt,
        kind: "played",
        label: r.roundType === "sim" ? "Sim round" : "Course round",
        detail: r.holes ? `${r.holes} holes` : undefined,
        sim: r.roundType === "sim",
        // Backlogged rounds fill in the calendar but only count for the
        // streak when logged in the same week they were played.
        noStreak: !!r.loggedAt && weekKey(r.loggedAt) !== weekKey(r.recordedAt),
      })),
  ];
  return events.filter((e) => !Number.isNaN(Date.parse(e.at))).sort((a, b) => a.at.localeCompare(b.at));
}

function mergeById<T extends { id: string }>(a: T[], b: T[]): T[] {
  const seen = new Set<string>();
  return [...a, ...b].filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

/**
 * Tests and Combines from the database plus this device's copy. Read only:
 * the Test tab and Combine screen handle uploading local results.
 */
export async function fetchTestsAndCombine(): Promise<{ tests: TestAttempt[]; combine: CombineAttempt[]; customTests: CustomTestAttempt[] }> {
  const { fetchTestAttempts, fetchCombineAttempts, fetchCustomTestAttempts } = await import("./db");
  const [tests, combine, customTests] = await Promise.all([
    fetchTestAttempts().catch(() => [] as TestAttempt[]),
    fetchCombineAttempts().catch(() => [] as CombineAttempt[]),
    fetchCustomTestAttempts().catch(() => [] as CustomTestAttempt[]),
  ]);
  return {
    tests: mergeById(tests, loadTestAttempts()),
    combine: mergeById(combine, loadCombineAttempts()),
    customTests: mergeById(customTests, loadCustomTestAttempts()),
  };
}

/** What happened on each day: practice, played, or both. */
export function dayKinds(events: ActivityEvent[]): Map<string, DayKind> {
  const map = new Map<string, DayKind>();
  for (const e of events) {
    const key = dayKey(e.at);
    const prev = map.get(key);
    if (!prev) map.set(key, e.kind);
    else if (prev !== e.kind && prev !== "both") map.set(key, "both");
  }
  return map;
}

/** Days with a simulator round, shown with a dot on the calendar. */
export function simDays(events: ActivityEvent[]): Set<string> {
  return new Set(events.filter((e) => e.sim).map((e) => dayKey(e.at)));
}

/** The events on one Eastern day. */
export function eventsOn(events: ActivityEvent[], day: string): ActivityEvent[] {
  return events.filter((e) => dayKey(e.at) === day);
}

function prevWeek(key: string): string {
  return new Date(Date.parse(key) - WEEK_MS).toISOString().slice(0, 10);
}

export interface StreakInfo {
  current: number;      // weeks in a row, counting this week if it already has an activity
  best: number;         // longest run ever
  thisWeekDone: boolean;
}

export function weeklyStreak(events: ActivityEvent[], now: Date | number = Date.now()): StreakInfo {
  const weeks = new Set(events.filter((e) => !e.noStreak).map((e) => weekKey(e.at)));
  const thisWeek = weekKey(now);
  const thisWeekDone = weeks.has(thisWeek);

  let current = 0;
  let cur = thisWeekDone ? thisWeek : prevWeek(thisWeek);
  while (weeks.has(cur)) { current++; cur = prevWeek(cur); }

  const sorted = [...weeks].sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && Date.parse(sorted[i]) - Date.parse(sorted[i - 1]) === WEEK_MS ? run + 1 : 1;
    if (run > best) best = run;
  }
  return { current, best: Math.max(best, current), thisWeekDone };
}

export interface CalendarDay {
  key: string;  // YYYY-MM-DD
  date: number; // day of month
}

/** A month as Monday-first rows; null cells pad the first and last rows. */
export function monthGrid(year: number, month: number): (CalendarDay | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (CalendarDay | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) {
    const key = new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10);
    cells.push({ key, date: d });
  }
  while (cells.length % 7) cells.push(null);
  const rows: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

export interface YearInsights {
  practiceDays: number;
  roundsPlayed: number;
  practiceWeeks: number;
  playWeeks: number;
  topWeekday: string | null; // e.g. "Saturdays"
  bestStreak: number;
}

/** Simple totals for one calendar year (Eastern). */
export function yearInsights(events: ActivityEvent[], year: number): YearInsights {
  const inYear = events.filter((e) => dayKey(e.at).startsWith(`${year}-`));
  const practice = inYear.filter((e) => e.kind === "practice");
  const played = inYear.filter((e) => e.kind === "played");
  const practiceDays = new Set(practice.map((e) => dayKey(e.at)));

  const byWeekday = Array(7).fill(0) as number[];
  for (const d of practiceDays) byWeekday[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]++;
  const top = Math.max(...byWeekday);

  return {
    practiceDays: practiceDays.size,
    roundsPlayed: played.length,
    practiceWeeks: new Set(practice.map((e) => weekKey(e.at))).size,
    playWeeks: new Set(played.map((e) => weekKey(e.at))).size,
    topWeekday: top > 0 ? WEEKDAY_NAMES[byWeekday.indexOf(top)] : null,
    bestStreak: weeklyStreak(inYear).best,
  };
}

/** Readable label for a day key, like "Tue, Dec 2". */
export function dayLabel(key: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
