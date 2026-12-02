// How a block session runs. Guided walks through one block at a time;
// Checklist shows the whole session on one screen to check off in any order.
// The last choice is remembered on this device.

export type RunMode = "guided" | "checklist";

const KEY = "range-rat:run-mode";

export function loadRunMode(): RunMode {
  try {
    return localStorage.getItem(KEY) === "checklist" ? "checklist" : "guided";
  } catch {
    return "guided";
  }
}

export function saveRunMode(mode: RunMode) {
  try { localStorage.setItem(KEY, mode); } catch {}
}
