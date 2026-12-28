export interface ActiveSessionMarker {
  type: "practice" | "putting" | "round-warmup" | "play-solo" | "play-game" | "combine" | "ctp" | "grid" | "fairway" | "test" | "chipping";
  route: string;
  label: string;     // shown as first line on Home resume card
  subtitle: string;  // shown as second line
}

const KEY = "range-rat:active-session";

// An unfinished range or Putting Green session is stored whole under this key.
// Only the Practice screen may replace or clear it, so starting or leaving a
// game, a test or a warm up never throws away balls already hit.
export function holdsPractice(m: (ActiveSessionMarker & Record<string, unknown>) | null): boolean {
  return !!m && ("run" in m || "puttingRunner" in m || "session" in m);
}

export function saveActiveMarker(marker: ActiveSessionMarker): void {
  try {
    if (holdsPractice(loadActiveMarker())) return;
    localStorage.setItem(KEY, JSON.stringify(marker));
  } catch {}
}

export function loadActiveMarker(): (ActiveSessionMarker & Record<string, unknown>) | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function clearActiveSession(): void {
  if (holdsPractice(loadActiveMarker())) return;
  try { localStorage.removeItem(KEY); } catch {}
}
