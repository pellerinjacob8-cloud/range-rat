import type { PlanKind } from "./practicePlan";

// Free accounts get a weekly taste of Pro on the Practice tab:
// - one Built for you session a week
// - one Pro plan free all week, rotating through the Pro plans
// Weeks start Monday at midnight Eastern time.

// Saved as the session's bucket when a finished range session included
// Built for you blocks, so the weekly free use is counted on every device.
export const FOR_YOU_BUCKET = "for-you";

const ROTATION: Exclude<PlanKind, "standard">[] = ["scoring", "striking", "pre-round", "play-holes"];
const ROTATION_START = "2026-11-30"; // a Monday; Scoring day is free that week
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const NY_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The Monday (Eastern) of the week a moment falls in, as YYYY-MM-DD. */
export function weekKey(at: Date | string | number = Date.now()): string {
  const parts = Object.fromEntries(NY_PARTS.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  const sinceMonday = Math.max(0, WEEKDAYS.indexOf(parts.weekday));
  const day = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) - sinceMonday);
  return new Date(day).toISOString().slice(0, 10);
}

/** The Pro plan free accounts can use this week. */
export function freePlanThisWeek(now: Date | number = Date.now()): Exclude<PlanKind, "standard"> {
  const weeks = Math.round((Date.parse(weekKey(now)) - Date.parse(ROTATION_START)) / WEEK_MS);
  return ROTATION[((weeks % ROTATION.length) + ROTATION.length) % ROTATION.length];
}

/** Can this golfer start this kept run again? Not when it's a Pro plan or a Built for you session that's locked now. */
export function canRunAgain(kept: { goal: string; blocks: { forYou?: unknown }[] }, isPro: boolean, canForYou: boolean): boolean {
  const proPlan = (ROTATION as string[]).includes(kept.goal);
  if (proPlan && !isPro && kept.goal !== freePlanThisWeek()) return false;
  return !kept.blocks.some((b) => b.forYou) || canForYou;
}

/** True when one of these sessions used this week's free Built for you. */
export function usedForYouThisWeek(sessions: { completedAt: string; filters?: { bucket?: string } }[], now: Date | number = Date.now()): boolean {
  const week = weekKey(now);
  return sessions.some((s) => s.filters?.bucket === FOR_YOU_BUCKET && weekKey(s.completedAt) === week);
}
