import { CircleDot, Crosshair, Flag, Target } from "lucide-react";

// The practice areas in the Start sheet. The Practice tab uses PRACTICE_CARDS.
export const PRACTICE_AREAS = [
  { key: "range" as const, Icon: Target, label: "Driving Range", sub: "Build a full swing session" },
  { key: "putting" as const, Icon: CircleDot, label: "Putting Green", sub: "Stations, drills and games" },
  { key: "chipping" as const, Icon: Flag, label: "Chipping", sub: "Shot mix, ladder, Up and Down" },
];

// The four equal cards on the Practice tab.
export const PRACTICE_CARDS = [
  { key: "range", Icon: Target, label: "Driving range", sub: "Full swing" },
  { key: "putting", Icon: CircleDot, label: "Putting green", sub: "Stations and drills" },
  { key: "chipping", Icon: Flag, label: "Chipping", sub: "Up and downs" },
  { key: "test", Icon: Crosshair, label: "Test your game", sub: "Score and compare" },
] as const;

export type PracticeCardKey = (typeof PRACTICE_CARDS)[number]["key"];

export type PracticeAreaKey = (typeof PRACTICE_AREAS)[number]["key"];

// Saved sessions and recent runs: the row on the Practice tab, its See all
// screen, the Start sheet and Home all use this name.
export const MY_SESSIONS = { label: "My sessions", sub: "Favorites and recent" };

// The two ways to build a session, same names on the Practice tab and in the
// Start sheet: the range quiz, and the block by block builder.
export const BUILD_FOR_ME = { label: "Build it for me", sub: "Four questions, done" };
export const BUILD_MYSELF = { label: "Build it myself", sub: "Choose every block" };

// The session finished most often lately (src/lib/usual.ts)
export const MOST_RUN = "The one you run most";

export const TEST_YOUR_GAME = { label: "Test your game", sub: "Stock tests, putting tests and the Combine" };

// Last known number of saved sessions, so the cards don't jump under a thumb
// while they load.
const SESSION_COUNT_KEY = "range-rat:session-count";
export function loadSessionCount(): number {
  try { return Number(localStorage.getItem(SESSION_COUNT_KEY)) || 0; } catch { return 0; }
}
export function rememberSessionCount(count: number): void {
  try { localStorage.setItem(SESSION_COUNT_KEY, String(count)); } catch {}
}
