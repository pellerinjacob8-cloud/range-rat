import { useEffect, useState } from "react";

// One app wide setting for how yardages read: Exact (whole yards, the
// default) or Nearest 5. Only the display changes; exact numbers stay saved.

export type YardRounding = "exact" | "five";

const KEY = "range-rat:yard-rounding";
const EVENT = "range-rat:yard-rounding";

export function loadYardRounding(): YardRounding {
  try { return localStorage.getItem(KEY) === "five" ? "five" : "exact"; } catch { return "exact"; }
}

export function saveYardRounding(r: YardRounding) {
  try { localStorage.setItem(KEY, r); } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function roundYards(n: number, r: YardRounding = loadYardRounding()): number {
  return r === "five" ? Math.round(n / 5) * 5 : Math.round(n);
}

// Live setting for components, so a change on Profile shows everywhere.
export function useYardRounding(): [YardRounding, (n: number) => number] {
  const [r, setR] = useState<YardRounding>(loadYardRounding);
  useEffect(() => {
    const sync = () => setR(loadYardRounding());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return [r, (n: number) => roundYards(n, r)];
}

export const ROUNDING_LABEL: Record<YardRounding, string> = { exact: "Exact", five: "Nearest 5" };
