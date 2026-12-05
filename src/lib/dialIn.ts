import { fetchDialIns, insertDialIn, saveYardage, type DialInRow, type SwingYardages, type YardageMap } from "./db";

// Dial in yardages: hit at least 6 shots with a club, type each carry, and
// the average of the good ones becomes the club's stock number. A clear
// mishit (a chunk or a thin one) is dropped so it can't drag the number down.

export type Swing = DialInRow["swing"];
export type DialIn = DialInRow;

export const MIN_SHOTS = 6;
export const MAX_SHOTS = 15;

export const SWINGS: { key: Swing; label: string; long: string; col: keyof SwingYardages }[] = [
  { key: "full", label: "Full", long: "full swing", col: "fullSwing" },
  { key: "threeQuarter", label: "¾", long: "¾ swing", col: "threeQuarterSwing" },
  { key: "half", label: "½", long: "½ swing", col: "halfSwing" },
];

export function swingInfo(s: Swing) {
  return SWINGS.find((x) => x.key === s)!;
}

function median(xs: number[]): number {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export interface StockResult {
  stock: number | null;  // whole yards, or null until there are enough shots
  dropped: number[];     // indexes into the valid shots list
  count: number;         // valid shots typed
}

// Shots far from the middle of the group are dropped. "Far" is the larger of
// three typical spreads (MAD), 8% of the median, or 8 yards, so a normal
// spread of good shots is never touched. At most a third of the shots can be
// dropped, worst first.
export function computeStock(shots: number[]): StockResult {
  const valid = shots.filter((n) => Number.isFinite(n) && n > 0);
  if (valid.length < MIN_SHOTS) return { stock: null, dropped: [], count: valid.length };
  const med = median(valid);
  const mad = median(valid.map((n) => Math.abs(n - med)));
  const limit = Math.max(3 * 1.4826 * mad, med * 0.08, 8);
  const far = valid
    .map((n, i) => ({ i, off: Math.abs(n - med) }))
    .filter((x) => x.off > limit)
    .sort((a, b) => b.off - a.off)
    .slice(0, Math.floor(valid.length / 3))
    .map((x) => x.i);
  const kept = valid.filter((_, i) => !far.includes(i));
  const stock = Math.round(kept.reduce((s, n) => s + n, 0) / kept.length);
  return { stock, dropped: far.sort((a, b) => a - b), count: valid.length };
}

// ─── Local copies (per account) ──────────────────────────────────────────────

function uid(): string {
  try { return localStorage.getItem("rangeRat_profile_uid") ?? ""; } catch { return ""; }
}

const LIST_KEY = "range-rat:dial-ins";
const DRAFT_KEY = "range-rat:dial-in-draft";
const YARDAGE_KEY = "rangeRat_yardages";

export function loadDialIns(): DialIn[] {
  try { return JSON.parse(localStorage.getItem(`${LIST_KEY}:${uid()}`) ?? "[]") as DialIn[]; }
  catch { return []; }
}

function writeDialIns(list: DialIn[]) {
  try { localStorage.setItem(`${LIST_KEY}:${uid()}`, JSON.stringify(list)); } catch {}
}

// Server rows plus any local ones that never uploaded (table missing or
// offline). Local only rows are uploaded again on the next visit.
export async function syncDialIns(): Promise<DialIn[]> {
  const local = loadDialIns();
  let remote: DialIn[];
  try { remote = await fetchDialIns(); } catch { return local; }
  const ids = new Set(remote.map((r) => r.id));
  const missing = local.filter((l) => !ids.has(l.id));
  for (const m of missing) {
    try { await insertDialIn(m); } catch { break; }
  }
  const merged = [...remote, ...missing].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  writeDialIns(merged);
  return merged;
}

// Saves the number to the bag's yardages (the same place Quick setup writes)
// and keeps the dial in for history. Throws only if the yardage itself fails.
export async function saveDialIn(
  d: Omit<DialIn, "id" | "createdAt">,
  current: YardageMap,
): Promise<{ record: DialIn; yardages: YardageMap }> {
  const record: DialIn = { ...d, id: `dial-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, createdAt: new Date().toISOString() };
  const prev: SwingYardages = current[d.clubId] ?? { halfSwing: null, threeQuarterSwing: null, fullSwing: null };
  const next: SwingYardages = { ...prev, [swingInfo(d.swing).col]: d.carry };
  const yardages = { ...current, [d.clubId]: next };
  try {
    const all = JSON.parse(localStorage.getItem(YARDAGE_KEY) ?? "{}");
    localStorage.setItem(YARDAGE_KEY, JSON.stringify({ ...all, [d.clubId]: next }));
  } catch {}
  await saveYardage(d.clubId, next);
  writeDialIns([...loadDialIns(), record]);
  insertDialIn(record).catch(() => {});
  return { record, yardages };
}

export function historyFor(list: DialIn[], clubId: string, swing: Swing): DialIn[] {
  return list.filter((d) => d.clubId === clubId && d.swing === swing);
}

export function isDialed(list: DialIn[], clubId: string): boolean {
  return list.some((d) => d.clubId === clubId && d.swing === "full");
}

// ─── Drafts (shots typed so far), so stopping mid club picks up again ────────

// One draft per club and swing, so moving between clubs never loses shots.
type Drafts = Record<string, { shots: string[]; at: number }>;

function readDrafts(): Drafts {
  try {
    const d = JSON.parse(localStorage.getItem(`${DRAFT_KEY}:${uid()}`) ?? "{}");
    return d && typeof d === "object" && !Array.isArray(d) ? (d as Drafts) : {};
  } catch { return {}; }
}

export function loadDraft(clubId: string, swing: Swing): string[] | null {
  const d = readDrafts()[`${clubId}:${swing}`];
  return d && Array.isArray(d.shots) ? d.shots : null;
}

export function saveDraft(clubId: string, swing: Swing, shots: string[] | null) {
  const all = readDrafts();
  const key = `${clubId}:${swing}`;
  if (shots && shots.some((s) => s.trim())) all[key] = { shots, at: Date.now() };
  else delete all[key];
  try { localStorage.setItem(`${DRAFT_KEY}:${uid()}`, JSON.stringify(all)); } catch {}
}

// The club the golfer was last typing shots for, to pick up from.
export function latestDraft(): { clubId: string; swing: Swing } | null {
  const entries = Object.entries(readDrafts()).sort((a, b) => b[1].at - a[1].at);
  if (!entries.length) return null;
  const [clubId, swing] = entries[0][0].split(":");
  return SWINGS.some((s) => s.key === swing) ? { clubId, swing: swing as Swing } : null;
}
