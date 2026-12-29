import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { freePlanThisWeek } from "./freeTaste";
import { PLANS, buildPlan, type BagClubLike, type PlanKind, type PlanLength } from "./practicePlan";
import { FINAL_TEST_ID } from "./drills";

// The range session a golfer keeps coming back to, in the Start menu. Shows only
// once the same session was finished 3 times in the last 3 weeks. A saved or
// custom session is known by its name; a plan (Standard, Scoring day and so
// on) by its label and length.

export type Usual =
  | { kind: "favorite"; id: string; label: string }
  | { kind: "plan"; label: string; plan?: PlanKind; length?: PlanLength };

export const RUN_AGAIN_FINISHES = 3;
export const RUN_AGAIN_DAYS = 21;

// The last answer is kept on the phone, so the card is in its spot right away
// and ?usual=1 knows what to open.
const KEY = "range-rat:run-again";

export function loadUsual(): Usual | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as Usual;
    if (u?.kind === "favorite" && typeof u.id === "string" && typeof u.label === "string") return u;
    if (u?.kind === "plan" && typeof u.label === "string") return u;
  } catch {}
  return null;
}

function rememberUsual(u: Usual | null): void {
  try {
    if (u) localStorage.setItem(KEY, JSON.stringify(u));
    else localStorage.removeItem(KEY);
  } catch {}
}

interface SessionLike {
  completedAt: string;
  area?: string;
  drillCount: number;
  filters?: { goal?: string };
}

interface FavoriteLike {
  id: string;
  name: string;
  session: { id: string }[];
}

function planFor(label: string): { plan: PlanKind; length?: PlanLength } | null {
  if (label === "Quick session") return { plan: "standard", length: "quick" };
  if (label === "Full session") return { plan: "standard", length: "full" };
  const plan = PLANS.find((p) => p.value !== "standard" && p.label === label);
  return plan ? { plan: plan.value } : null;
}

const blocksIn = (blocks: { id: string }[]) => blocks.filter((b) => b.id !== FINAL_TEST_ID).length;

// The session finished most often in the window, latest first on a tie, or
// null. Finished means every block was done; the final test can be skipped.
// `planOk`: plans this golfer can run (Pro plans on a free account can't).
export function pickRunAgain(
  sessions: SessionLike[],
  favorites: FavoriteLike[],
  bag: BagClubLike[],
  planOk: (plan: PlanKind) => boolean,
  now = Date.now(),
): Usual | null {
  const since = now - RUN_AGAIN_DAYS * 24 * 60 * 60 * 1000;
  const groups = new Map<string, SessionLike[]>();
  for (const s of sessions) {
    if ((s.area ?? "range") !== "range" || !(Date.parse(s.completedAt) >= since)) continue;
    const label = s.filters?.goal ?? "";
    groups.set(label, [...(groups.get(label) ?? []), s]);
  }
  let best: { usual: Usual; count: number; last: string } | null = null;
  for (const [label, runs] of groups) {
    if (runs.length < RUN_AGAIN_FINISHES) continue;
    const fav = favorites.find((f) => f.name === label);
    const plan = fav ? null : planFor(label);
    if (!fav && !(plan && planOk(plan.plan))) continue;
    const need = fav
      ? blocksIn(fav.session)
      : blocksIn(buildPlan({ plan: plan!.plan, length: plan!.length ?? "quick", addOns: [], level: "learning" }, bag));
    const finished = runs.filter((s) => s.drillCount >= need);
    if (finished.length < RUN_AGAIN_FINISHES) continue;
    const last = finished.reduce((m, s) => (s.completedAt > m ? s.completedAt : m), "");
    if (best && (finished.length < best.count || (finished.length === best.count && last <= best.last))) continue;
    best = {
      usual: fav ? { kind: "favorite", id: fav.id, label } : { kind: "plan", label, ...plan! },
      count: finished.length,
      last,
    };
  }
  return best?.usual ?? null;
}

// `enabled`: false skips the lookup (a closed sheet).
export function useUsual(enabled = true): Usual | null {
  const { isPro } = useAuth();
  const [usual, setUsual] = useState<Usual | null>(() => loadUsual());
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    Promise.all([
      import("./db").then(async (m) => [await m.fetchSessionsLight(), await m.fetchPlayableBag()] as const),
      import("./favorites").then((m) => m.loadFavoritesAsync()),
    ])
      .then(([[sessions, bag], favorites]) => {
        if (!live) return;
        const u = pickRunAgain(sessions, favorites, bag, (p) => p === "standard" || isPro || p === freePlanThisWeek());
        rememberUsual(u);
        setUsual(u);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [enabled, isPro]);
  return usual;
}
