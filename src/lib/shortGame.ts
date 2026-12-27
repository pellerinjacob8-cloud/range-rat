import type { BlockScore, PuttBreak, ShortKind, ShortSpec } from "./drills";

// Putting and chipping blocks in the session builder. They run in the same
// runner as full swing blocks (Hit / Miss, ball boxes, pass mark); only the
// fields and the words change. Putts are in feet, chips in yards, and the
// circle on both is in feet.

export const PUTT_MIN_FT = 1;
export const PUTT_MAX_FT = 40; // longer than this is rare for most golfers
export const CHIP_MIN_YDS = 1;
export const CHIP_MAX_YDS = 40;
export const PUTT_CHIPS_FT = [3, 6, 10, 20, 30];
export const CHIP_CHIPS_YDS = [5, 10, 15, 20, 30];
export const CHIP_CIRCLES_FT = [3, 6, 10] as const;
export const LAG_CIRCLE_FT = 3;

export const BREAKS: { value: PuttBreak; label: string; short: string }[] = [
  { value: "straight", label: "Straight", short: "Straight" },
  { value: "lr", label: "Left to right", short: "L to R" },
  { value: "rl", label: "Right to left", short: "R to L" },
];

export function breakLabel(brk: PuttBreak | undefined): string {
  return BREAKS.find((b) => b.value === brk)?.label ?? "Straight";
}

export function clampShort(kind: ShortKind, n: number): number {
  const lo = kind === "putt" ? PUTT_MIN_FT : CHIP_MIN_YDS;
  const hi = kind === "putt" ? PUTT_MAX_FT : CHIP_MAX_YDS;
  return Math.max(lo, Math.min(hi, Math.round(n) || lo));
}

export function distUnit(kind: ShortKind): string {
  return kind === "putt" ? "ft" : "yds";
}

// "12 ft" or "15 yds"
export function distLabel(s: ShortSpec): string {
  return `${s.dist} ${distUnit(s.kind)}`;
}

// "12 ft · Left to right", "15 yds"
export function shortTag(s: ShortSpec): string {
  return s.kind === "putt" && s.brk && s.brk !== "straight" ? `${distLabel(s)} · ${breakLabel(s.brk)}` : distLabel(s);
}

// A stored putting or chipping spec, checked, or null.
export function cleanShort(raw: unknown): { short: ShortSpec } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.kind !== "putt" && r.kind !== "chip") return null;
  if (typeof r.dist !== "number" || !Number.isFinite(r.dist)) return null;
  const kind = r.kind as ShortKind;
  const brk = kind === "putt" && BREAKS.some((b) => b.value === r.brk) ? (r.brk as PuttBreak) : undefined;
  return { short: { kind, dist: clampShort(kind, r.dist), ...(brk ? { brk } : {}) } };
}

// What counts as a hit, said the same way everywhere.
// "Hit = holed", "Hit = inside 3 ft", "Hit = up and down", "Hit = inside 5 yds"
export function hitRule(score: BlockScore | undefined, short: ShortSpec | undefined): string | null {
  if (!score) return null;
  if (score.streak) return `${score.need} in a row. A miss starts it over.`;
  if (short) {
    if (score.updown) return "Hit = up and down";
    if (score.radius) return `Hit = inside ${score.radius} ft`;
    return short.kind === "putt" ? "Hit = holed" : null;
  }
  if (score.fairway) return `Hit = within ${score.fairway / 2} yds left or right${score.carry ? `, ${score.carry.min} to ${score.carry.max} carry` : ""}`;
  return score.radius ? `Hit = inside ${score.radius} yds` : null;
}

// Short form for lists: "holed", "inside 3 ft", "up and down", "inside 5 yds"
export function ruleTag(score: BlockScore | undefined, short: ShortSpec | undefined): string {
  const rule = hitRule(score, short);
  if (!rule) return "";
  if (score?.streak) return `${score.need} in a row`;
  if (score?.fairway) return `${score.fairway} yd fairway${score.carry ? `, ${score.carry.min} to ${score.carry.max} carry` : ""}`;
  return rule.replace(/^Hit = /, "");
}

// The word on the Hit button.
export function hitWord(score: BlockScore | undefined, short: ShortSpec | undefined): string {
  if (short?.kind === "putt" && !score?.radius) return "Made";
  if (score?.updown) return "Saved";
  return "Hit";
}

// Title for a block in results and history: "6 ft putt", "20 ft lag", "15 yd chip".
export function shortTitle(s: ShortSpec, score?: BlockScore): string {
  if (s.kind === "putt") return `${s.dist} ft ${score?.radius ? "lag" : "putt"}`;
  return `${s.dist} yd ${score?.updown ? "up and down" : "chip"}`;
}

export function sectionForShort(kind: ShortKind): string {
  return kind === "putt" ? "Putting" : "Chipping";
}

// One short why and what good looks like, shown with each block in the
// runner so a list of blocks reads like a lesson, not a chore.
export function shortGuide(s: ShortSpec, score?: BlockScore): { why: string; good: string } {
  if (s.kind === "putt") {
    if (score?.streak) {
      return {
        why: "Short putts feel easy until one counts. This puts a little pressure on every stroke.",
        good: "Same routine every ball. Pick a spot, hold your finish.",
      };
    }
    if (s.dist <= 4) {
      return {
        why: "Most three putts end with a short one missed. Make these automatic.",
        good: "Firm and square. Ball hits the back of the cup.",
      };
    }
    if (s.dist <= 10) {
      const brk = s.brk && s.brk !== "straight";
      return {
        why: brk ? "Breaking putts from here are where good rounds are saved." : "The scoring zone. Tour players make about half from 8 ft.",
        good: brk ? "Pick a high point on the break and start it there. Let the slope do the rest." : "Start it on your line and roll it 12 to 18 inches past if it misses.",
      };
    }
    if (s.dist <= 20) {
      return {
        why: "From here you're trying to make it, but a tap in is a fine result.",
        good: "Speed first. Anything that misses finishes inside 3 ft.",
      };
    }
    return {
      why: "Lag putting kills three putts. Pace matters more than the line.",
      good: "Finish inside 3 ft. Past the hole beats short.",
    };
  }
  if (score?.updown) {
    return {
      why: "Up and downs are how you save par after missing a green.",
      good: "Chip it close, then hole the putt. Two shots, one score.",
    };
  }
  if (s.dist <= 10) {
    return {
      why: "Short chips should feel like a long putt. Get them close every time.",
      good: "Land it on your spot, let it roll out. Inside the circle.",
    };
  }
  return {
    why: "Longer chips and pitches test landing spot and carry.",
    good: "Pick one landing spot and hit it. Commit to the shot.",
  };
}
