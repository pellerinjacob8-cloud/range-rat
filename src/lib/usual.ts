import { useEffect, useState } from "react";
import { PLANS, type PlanKind, type PlanLength } from "./practicePlan";

// "Your usual": the last range session this golfer started, so Home, the
// Practice tab and the Start button can run it again in one tap. A saved or
// custom session is remembered by its id; a plan (Standard, Scoring day and
// so on) is remembered by its kind and length.

export type Usual =
  | { kind: "favorite"; id: string; label: string }
  | { kind: "plan"; label: string; plan?: PlanKind; length?: PlanLength };

const KEY = "range-rat:usual";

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

export function saveUsual(u: Usual): void {
  try { localStorage.setItem(KEY, JSON.stringify(u)); } catch {}
}

interface SessionLike {
  completedAt: string;
  area?: string;
  filters?: { goal?: string };
  blockScores?: { source?: string };
}

// Sessions finished before "Your usual" existed (or on another phone) only
// saved their name. Work out the usual from the latest range session: a
// saved or custom session by id or name, else a plan by its label. Shared
// links and anything else can't be re-run, so they give nothing.
export function usualFromHistory(sessions: SessionLike[], favorites: { id: string; name: string }[]): Usual | null {
  const range = sessions
    .filter((s) => (s.area ?? "range") === "range")
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const last = range[0];
  if (!last) return null;
  const label = last.filters?.goal ?? "";
  const byId = last.blockScores?.source ? favorites.find((f) => f.id === last.blockScores!.source) : undefined;
  const fav = byId ?? favorites.find((f) => f.name === label);
  if (fav) return { kind: "favorite", id: fav.id, label: fav.name };
  if (label === "Quick session" || label === "Full session") {
    return { kind: "plan", label, plan: "standard", length: label === "Quick session" ? "quick" : "full" };
  }
  const plan = PLANS.find((p) => p.label === label);
  if (plan) return { kind: "plan", label, plan: plan.value };
  return null;
}

// The usual for this device, filled in from history the first time.
// `enabled`: false skips the history lookup (a closed sheet).
export function useUsual(enabled = true): Usual | null {
  const [usual, setUsual] = useState<Usual | null>(() => loadUsual());
  useEffect(() => {
    if (!enabled) return;
    const saved = loadUsual();
    if (saved) { setUsual(saved); return; }
    let live = true;
    Promise.all([import("./db").then((m) => m.fetchSessions()), import("./favorites").then((m) => m.loadFavoritesAsync())])
      .then(([sessions, favorites]) => {
        const u = usualFromHistory(sessions, favorites);
        if (u && live) { saveUsual(u); setUsual(u); }
      })
      .catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  return usual;
}
