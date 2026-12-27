// Range or Sim. Any session can run either way: the switch is on the preview
// sheet and at the top of the runner, and the last choice is remembered on
// this device. Sessions don't store a mode of their own.

const KEY = "range-rat:sim-mode";

export function saveSimMode(sim: boolean) {
  try { localStorage.setItem(KEY, sim ? "sim" : "range"); } catch {}
}

// The mode a session opens in: the last one used on this device. Sessions
// built before 2026-12-27 carry a `sim` flag, used only until a first choice.
export function startSimMode(blocks: { sim?: boolean }[] = []): boolean {
  try {
    const last = localStorage.getItem(KEY);
    if (last) return last === "sim";
  } catch {}
  return blocks.some((b) => b.sim);
}
