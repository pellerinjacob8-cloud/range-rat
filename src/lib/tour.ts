import { useSyncExternalStore } from "react";
import { track } from "@/lib/trackEvent";

// "Show me around": a short look at the loop (practice it, score it, test it,
// see it improve). Screens are drawn by src/components/Tour.tsx.
//
// To add a stop (for example on-course tracking), add one entry to TOUR_STOPS
// with a new `feature` tag. New golfers get it as part of the whole thing.
// Golfers who already took or skipped it get a "What's new" card on Home for
// just that stop, once. Don't reuse or rename a tag: that is how a phone
// knows what its golfer has seen.

export interface TourStop {
  feature: string;
  title: string;
  body: string;
  route: "/" | "/practice" | "/custom-session" | "/tests" | "/stats";
  // The `data-tour` name to light up on that screen. Several elements can
  // share a name, and the light covers all of them. None: a plain card.
  target?: string;
  round?: boolean;
  // A small sample inside the card
  sample?: "score";
  // Used while a session is in progress, when `route` would open that session
  whileActive?: { route: "/"; target: string };
}

export const TOUR_STOPS: TourStop[] = [
  {
    feature: "start",
    title: "Everything starts here",
    body: "Practice, or log a round.",
    route: "/",
    target: "start",
    round: true,
  },
  {
    feature: "practice",
    title: "Practice",
    body: "Let us build your session, or build your own. Your favorites are right below, in My sessions.",
    route: "/practice",
    target: "practice-build",
    whileActive: { route: "/", target: "tab-practice" },
  },
  {
    feature: "range-quiz",
    title: "Range sessions built for you",
    body: "Tap Build it for me. Pick your time, clubs and focus, and your session is ready.",
    route: "/practice",
    target: "range-quiz",
    whileActive: { route: "/", target: "tab-practice" },
  },
  {
    feature: "score",
    title: "Score it",
    body: "Mark each ball a hit or a miss. On a sim? Switch to Sim, type your numbers and see where you miss.",
    route: "/custom-session",
    target: "sim-switch",
    sample: "score",
  },
  {
    feature: "test",
    title: "Test",
    body: "Same test, new score. Beat it.",
    route: "/tests",
  },
  {
    feature: "stats",
    title: "Stats",
    body: "Your streak, rounds and trends, so you can see it working.",
    route: "/stats",
  },
];

// ─── Seen or skipped, on this device ─────────────────────────────────────────

const SEEN_KEY = "range-rat:tour-seen";

// Feature tags this phone has been offered. null: never offered. With storage
// blocked everything reads as seen, so the card can't come back on every visit.
function loadSeen(): string[] | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : null;
  } catch {
    return TOUR_STOPS.map((s) => s.feature);
  }
}

function markAllSeen(): void {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(TOUR_STOPS.map((s) => s.feature))); } catch {}
}

export interface TourOffer {
  kind: "full" | "new";
  stops: TourStop[];
}

// What Home should offer: all of it, only the stops added since, or nothing.
export function offerFor(seen: string[] | null, stops: TourStop[]): TourOffer | null {
  if (!seen) return { kind: "full", stops };
  const fresh = stops.filter((s) => !seen.includes(s.feature));
  return fresh.length > 0 ? { kind: "new", stops: fresh } : null;
}

export function currentOffer(): TourOffer | null {
  return offerFor(loadSeen(), TOUR_STOPS);
}

export function skipOffer(offer: TourOffer): void {
  markAllSeen();
  track("tour_skipped", { kind: offer.kind, stop: "offer" });
}

// ─── The one that is running ─────────────────────────────────────────────────

export interface TourRun extends TourOffer {
  // stops.length is the closing card (full only)
  step: number;
}

let current: TourRun | null = null;
const listeners = new Set<() => void>();

function set(next: TourRun | null): void {
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function useTourRun(): TourRun | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

export function isTourOpen(): boolean {
  return current !== null;
}

// Starting counts as seen, so closing the app halfway doesn't bring the card back.
export function startTour(from: "offer" | "home" | "profile", offer: TourOffer = { kind: "full", stops: TOUR_STOPS }): void {
  markAllSeen();
  set({ ...offer, step: 0 });
  track("tour_started", { kind: offer.kind, from });
}

export function goToStep(step: number): void {
  if (current) set({ ...current, step });
}

export function endTour(): void {
  if (!current) return;
  const { kind, stops, step } = current;
  const finished = step >= (kind === "full" ? stops.length : stops.length - 1);
  set(null);
  if (finished) track("tour_completed", { kind });
  else track("tour_skipped", { kind, stop: stops[step].feature });
}
