import { CircleDot, Crosshair, Flag, Gamepad2, Shuffle, Target } from "lucide-react";

// The practice areas in the Start sheet. The Practice tab uses PRACTICE_CARDS.
export const PRACTICE_AREAS = [
  { key: "range" as const, Icon: Target, label: "Driving Range", sub: "Build a full swing session" },
  { key: "putting" as const, Icon: CircleDot, label: "Putting Green", sub: "Stations, drills and games" },
  { key: "chipping" as const, Icon: Flag, label: "Chipping", sub: "Shot mix, ladder, Up and Down" },
];

// The six equal cards on the Practice tab.
export const PRACTICE_CARDS = [
  { key: "range", Icon: Target, label: "Driving range", sub: "Full swing sessions" },
  { key: "putting", Icon: CircleDot, label: "Putting green", sub: "Stations and drills" },
  { key: "chipping", Icon: Flag, label: "Chipping", sub: "Shot mix, up and down" },
  { key: "test", Icon: Crosshair, label: "Test your game", sub: "Stock tests, Combine" },
  { key: "random", Icon: Shuffle, label: "Random practice", sub: "Random yardages" },
  { key: "games", Icon: Gamepad2, label: "Range games", sub: "Closest to pin, Grid" },
] as const;

export type PracticeCardKey = (typeof PRACTICE_CARDS)[number]["key"];

export type PracticeAreaKey = (typeof PRACTICE_AREAS)[number]["key"];

export const YOUR_SESSIONS = {
  label: "Your sessions",
  sub: (count: number) => `Saved and My Sessions · ${count}`,
};

// Shown until there is a saved session, then Your sessions takes over.
export const BUILD_SESSION = { label: "Build a session", sub: "Pick your clubs, balls and targets" };

export const RUN_AGAIN_LABEL = "Run it again";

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
