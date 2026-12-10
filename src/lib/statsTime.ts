// Time filter for the Stats tab: one row of ranges (1M to All) that every
// chart on the page reads, like a finance app.

export type TrendRange = "1M" | "3M" | "6M" | "YTD" | "1Y" | "All";
export const TREND_RANGES: TrendRange[] = ["1M", "3M", "6M", "YTD", "1Y", "All"];

// Start of a range (local midnight), or null for All.
export function rangeStart(r: TrendRange, now = new Date()): Date | null {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (r === "All") return null;
  if (r === "YTD") return new Date(now.getFullYear(), 0, 1);
  if (r === "1Y") { d.setFullYear(d.getFullYear() - 1); return d; }
  d.setMonth(d.getMonth() - (r === "1M" ? 1 : r === "3M" ? 3 : 6));
  return d;
}

// "last 3 months", used under the dashboard numbers.
export function rangeLabel(r: TrendRange): string {
  switch (r) {
    case "1M": return "last month";
    case "3M": return "last 3 months";
    case "6M": return "last 6 months";
    case "YTD": return "this year";
    case "1Y": return "last 12 months";
    case "All": return "all time";
  }
}

export function inRange(iso: string, r: TrendRange, now = new Date()): boolean {
  const start = rangeStart(r, now);
  return !start || new Date(iso) >= start;
}

export interface Bucket {
  start: Date;
  end: Date; // exclusive
  label: string;
}

function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

// Bars for a range: weeks (Monday start) up to 3 months, months after that.
// All starts at the first thing logged, or 3 months back when there is nothing.
export function buckets(r: TrendRange, earliest: string | null, now = new Date()): Bucket[] {
  let start = rangeStart(r, now);
  if (!start) {
    start = earliest ? new Date(earliest) : rangeStart("3M", now)!;
  }
  const out: Bucket[] = [];
  const short = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const spanDays = (now.getTime() - start.getTime()) / 86400000;
  if (spanDays <= 100) {
    for (let w = mondayOf(start); w <= now; ) {
      const next = new Date(w);
      next.setDate(next.getDate() + 7);
      out.push({ start: w, end: next, label: short(w) });
      w = next;
    }
  } else {
    for (let m = new Date(start.getFullYear(), start.getMonth(), 1); m <= now; ) {
      const next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
      const sameYear = m.getFullYear() === now.getFullYear();
      out.push({ start: m, end: next, label: m.toLocaleDateString("en-US", sameYear ? { month: "short" } : { month: "short", year: "2-digit" }) });
      m = next;
    }
  }
  return out;
}

// Adds up a value per bucket.
export function sumInBuckets<T>(list: Bucket[], items: T[], at: (x: T) => string, value: (x: T) => number): number[] {
  const sums = list.map(() => 0);
  for (const x of items) {
    const t = new Date(at(x)).getTime();
    const i = list.findIndex((b) => t >= b.start.getTime() && t < b.end.getTime());
    if (i >= 0) sums[i] += value(x);
  }
  return sums;
}
