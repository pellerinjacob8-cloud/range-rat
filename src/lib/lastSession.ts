import { drillsToBlocks, type PracticeBlock } from "./practicePlan";
import type { Favorite } from "./favorites";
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
  at?: string;        // when it was finished (runs kept before 2026-12-29 have none)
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

// My sessions, All: the last sessions on this phone, newest first. The newest
// run is also the last session above.
const RECENT_LIMIT = 50;
const recentKey = (uid: string) => `range-rat:recent-sessions:${uid}`;

export function loadRecentSessions(uid: string | undefined): LastSession[] {
  if (!uid) return [];
  try {
    const list = JSON.parse(localStorage.getItem(recentKey(uid)) ?? "null") as LastSession[] | null;
    const good = Array.isArray(list) ? list.filter((s) => typeof s?.label === "string" && Array.isArray(s.blocks) && s.blocks.length > 0) : [];
    if (good.length > 0) return good;
  } catch {}
  const last = loadLastSession(uid);
  return last ? [last] : [];
}

const shape = (blocks: PracticeBlock[]) => blocks.map((b) => [b.club, b.balls, b.yards ?? "", ...(b.short ? [b.short.dist, b.short.brk ?? "", b.short.lie ?? ""] : []), b.cue].join("|")).join("\n");
const sameRun = (a: LastSession, b: LastSession) =>
  a.sourceId || b.sourceId ? a.sourceId === b.sourceId : a.label === b.label && shape(a.blocks) === shape(b.blocks);

// Running the same session again moves it to the top instead of listing it twice.
export function addRecentSession(uid: string | undefined, s: LastSession): void {
  if (!uid) return;
  const list = [s, ...loadRecentSessions(uid).filter((o) => !sameRun(o, s))].slice(0, RECENT_LIMIT);
  try { localStorage.setItem(recentKey(uid), JSON.stringify(list)); } catch {}
}

// A run that was just saved points at its saved copy from then on.
export function linkSavedRun(uid: string | undefined, label: string, blocks: PracticeBlock[], saved: { id: string; name: string }): void {
  if (!uid) return;
  const hit = (s: LastSession) => s.label === label && shape(s.blocks) === shape(blocks);
  const link = (s: LastSession): LastSession => (hit(s) ? { ...s, label: saved.name, source: "custom", sourceId: saved.id } : s);
  const list = loadRecentSessions(uid).map(link);
  const last = loadLastSession(uid);
  try {
    localStorage.setItem(recentKey(uid), JSON.stringify(list));
    if (last) saveLastSession(uid, link(last));
  } catch {}
}

// A favorite that lost its star stays in All on this phone. Keeps its id, so a
// new star brings back the same session with its Last and Best. False when the
// phone couldn't store it, and then it must stay a favorite.
export function keepUnstarred(uid: string | undefined, fav: Favorite): boolean {
  const run = loadRecentSessions(uid).find((s) => s.sourceId === fav.id);
  addRecentSession(uid, {
    label: fav.name, blocks: drillsToBlocks(fav.session), goal: "custom", source: "unsaved", sourceId: fav.id,
    at: run?.at ?? new Date(fav.createdAt).toISOString(),
  });
  return loadRecentSessions(uid).some((s) => s.sourceId === fav.id && s.source === "unsaved");
}

// Delete takes a session off this phone too.
export function forgetSession(uid: string | undefined, id: string): void {
  if (!uid) return;
  const list = loadRecentSessions(uid).filter((s) => s.sourceId !== id);
  try {
    localStorage.setItem(recentKey(uid), JSON.stringify(list));
    if (loadLastSession(uid)?.sourceId === id) localStorage.removeItem(key(uid));
  } catch {}
}

// The same blocks, with new numbers on random ones.
export function freshBlocks(blocks: PracticeBlock[]): PracticeBlock[] {
  return blocks.map((b) => (b.random ? { ...b, ...(cleanRandom(withoutSeed(b.random)) ?? {}) } : b));
}
