import { TESTS, testDef, type TestAttempt, type TestConfig, type TestId } from "./tests";

// "Share my score" on a built in test (Stock Club Test, Distance Ladder,
// Fairway Finder). The setup and the score travel in a /take link, so the
// friend gets the exact same test. The score comes from the link, so it is
// never labeled verified, and nothing compares results afterwards.

export interface TestShare {
  config: TestConfig; // monitor is left off: the taker's own setting decides
  hits: number;
  total: number;
  name?: string;
}

export type TestShareSearch = Partial<Record<"t" | "c" | "k" | "g" | "st" | "w" | "b" | "s" | "n", string>>;

const CLUB_TYPES = ["driver", "wood", "hybrid", "iron", "wedge"];

const int = (v: string | undefined): number | null => (v !== undefined && /^\d{1,3}$/.test(v) ? Number(v) : null);
const text = (v: string | undefined, max: number): string =>
  (v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max);

export function testShareUrl(origin: string, attempt: TestAttempt, name: string): string {
  const q: Record<string, string> = {
    t: attempt.testId,
    c: attempt.club.slice(0, 30),
    k: attempt.clubType,
    w: String(attempt.window),
    b: String(attempt.total),
    s: `${attempt.hits}-${attempt.total}`,
  };
  if (attempt.target !== null) q.g = String(attempt.target);
  if (attempt.testId === "ladder" && attempt.step !== undefined) q.st = String(attempt.step);
  const first = name.trim().split(/\s+/)[0];
  if (first) q.n = first.slice(0, 30);
  return `${origin}/take?${new URLSearchParams(q).toString()}`;
}

export function parseTestShare(s: TestShareSearch): TestShare | null {
  const id = s.t as TestId;
  if (!TESTS.some((t) => t.id === id)) return null;
  const def = testDef(id);
  const club = text(s.c, 30);
  const clubType = s.k && CLUB_TYPES.includes(s.k) ? s.k : null;
  const window = int(s.w);
  const balls = int(s.b);
  const score = s.s?.match(/^(\d{1,3})-(\d{1,3})$/);
  if (!club || !clubType || window === null || balls === null || !score) return null;
  if (!def.lengths.includes(balls)) return null;
  if (id === "fairway" ? window < 15 || window > 60 : window < 2 || window > 30) return null;
  const hits = Number(score[1]);
  const total = Number(score[2]);
  if (total !== balls || hits > total) return null;

  let target: number | null = null;
  let step: number | undefined;
  if (id !== "fairway") {
    target = int(s.g);
    if (target === null || target < 20 || target > 320) return null;
    if (id === "ladder") {
      step = int(s.st) ?? 10;
      if (step < 5 || step > 20 || target > 150) return null;
    }
  }
  const name = text(s.n, 30);
  return {
    config: { testId: id, club, clubType, target, ...(step !== undefined ? { step } : {}), window, monitor: false, balls },
    hits,
    total,
    ...(name ? { name } : {}),
  };
}

// The setup waits on this device until the Test tab starts it, so it
// survives signup and sign in.
const TAKE_KEY = "range-rat:test-take";

export function rememberTestTake(config: TestConfig): void {
  try { localStorage.setItem(TAKE_KEY, JSON.stringify({ config, at: Date.now() })); } catch {}
}

// Read once, then cleared. Older than a day is ignored.
export function takeTestTake(): TestConfig | null {
  try {
    const raw = localStorage.getItem(TAKE_KEY);
    localStorage.removeItem(TAKE_KEY);
    if (!raw) return null;
    const { config, at } = JSON.parse(raw) as { config: TestConfig; at: number };
    if (!config || Date.now() - at > 24 * 60 * 60 * 1000) return null;
    // Same checks as the link
    const back = parseTestShare({
      t: config.testId, c: config.club, k: config.clubType, w: String(config.window), b: String(config.balls),
      s: `0-${config.balls}`, ...(config.target !== null ? { g: String(config.target) } : {}),
      ...(config.step !== undefined ? { st: String(config.step) } : {}),
    });
    return back?.config ?? null;
  } catch { return null; }
}
