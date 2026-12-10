// "Your usual": the last range session this golfer started, so Home and the
// Start button can run it again in one tap. A saved or custom session is
// remembered by its id; a plan (Standard, Scoring day and so on) re-runs with
// the builder settings saved on this device.

export type Usual =
  | { kind: "favorite"; id: string; label: string }
  | { kind: "plan"; label: string };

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
