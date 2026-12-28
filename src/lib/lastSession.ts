import type { PracticeBlock } from "./practicePlan";
import { cleanRandom, withoutSeed } from "./randomTargets";
import type { QuizAnswers } from "./quizPlan";

// The last range session this golfer ran on this phone, kept whole so "Run my
// last session again" brings back the same blocks. Sessions saved online only
// hold results, not blocks. Kept per account, in case a phone is shared.

export interface LastSession {
  label: string;
  blocks: PracticeBlock[];
  goal: string;       // plan kind, quiz focus or where it came from
  bucket?: string;
  source: "plan" | "saved" | "custom" | "shared" | "unsaved";
  sourceId?: string;  // saved session it was run from, so its card keeps Last and Best
  quiz?: QuizAnswers; // what the golfer picked, when the quiz built it
}

const key = (uid: string) => `range-rat:last-session:${uid}`;

export function saveLastSession(uid: string | undefined, s: LastSession): void {
  if (!uid) return;
  try { localStorage.setItem(key(uid), JSON.stringify(s)); } catch {}
}

export function loadLastSession(uid: string | undefined): LastSession | null {
  if (!uid) return null;
  try {
    const s = JSON.parse(localStorage.getItem(key(uid)) ?? "null") as LastSession | null;
    return s && typeof s.label === "string" && Array.isArray(s.blocks) && s.blocks.length > 0 ? s : null;
  } catch { return null; }
}

// The same blocks, with new numbers on random ones.
export function freshBlocks(blocks: PracticeBlock[]): PracticeBlock[] {
  return blocks.map((b) => (b.random ? { ...b, ...(cleanRandom(withoutSeed(b.random)) ?? {}) } : b));
}
