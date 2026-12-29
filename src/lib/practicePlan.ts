import { CANONICAL_CLUBS, CIRCLE_SIZES, FINAL_TEST, FINAL_TEST_ID, MAX_FAIRWAY, MIN_FAIRWAY, type BlockScore, type CanonicalClub, type RandomSpec, type SessionDrill, type ShortSpec, type WedgeOption } from "./drills";
import { cleanRandom, withoutSeed } from "./randomTargets";
import { CHIP_CIRCLES_FT, cleanSetSize, cleanShort } from "./shortGame";
import { phaseOf } from "./phases";

// Range practice plan: a short, fixed list of blocks built from how a real
// golfer practices. Each block is one club, a ball count, and one short cue.
// Extra coaching lives in `detail` and only shows behind the Tip button.

export type PlanLevel = "learning" | "experienced";
export type PlanLength = "quick" | "full";
export type AddOn = "control" | "tee-shots";

// What a Pro "Built for you" session leans into, picked from the last round.
export type PlanFocus = "tee-shots" | "approach" | "short-game" | "putting";

// Session plans. Standard is free; the rest are Pro.
export type PlanKind = "standard" | "scoring" | "striking" | "pre-round" | "play-holes";

// Areas a session covers, saved with each finished session so Pro can spot
// what a golfer has been skipping.
export type PracticeAreaKey = "wedges" | "irons" | "control" | "tee-shots" | "holes";

export interface PracticeBlock {
  id: string;
  section: string;
  club: string;
  balls: number;
  unit: string;      // "balls" for normal blocks; legacy saved items may use "min"
  cue: string;
  detail?: string;
  aid?: string;      // training aid for this block, typed by the golfer
  altClub?: string;  // one tap swap in the runner (the tight fairway block: safe club or driver)
  forYou?: boolean;  // added or boosted by Built for you or practice balance
  area?: PracticeAreaKey;
  score?: BlockScore; // scored block from a custom session
  yards?: number;     // target carry in yards from a custom session
  random?: RandomSpec; // random block: a new target every ball
  short?: ShortSpec;   // putting or chipping block from a custom session
  setSize?: number;    // putting and chipping: scored once per set of this many balls
  // Built in Sim mode before 2026-12-27. Range or Sim is now picked per run;
  // this is only the opening guess until a first choice (startSimMode).
  sim?: boolean;
  // Wedge blocks: shown as "Wedge" with a pick of the golfer's own wedges.
  // Each option carries its own cue and target, so the numbers follow the
  // pick. `wedgeGroup` ties blocks that share a club (the three warm-ups).
  wedges?: WedgeOption[];
  wedgeGroup?: string;
}

export type { WedgeOption };

export interface PlanOptions {
  length: PlanLength;
  addOns: AddOn[];
  level: PlanLevel;
  focus?: PlanFocus | null;
  plan?: PlanKind;            // defaults to standard
  balance?: AddOn | null;     // Pro practice balance: add-on pulled in because it's been skipped
  targetBalls?: number | null; // golfer's total ball count; null keeps the plan's own counts
}

// Total ball choices on the Build tab, plus a typed number in this range.
export const BALL_TOTALS = [30, 40, 60, 80, 100, 120, 150];
export const MIN_TARGET_BALLS = 20;
export const MAX_TARGET_BALLS = 200;

export const PLANS: { value: PlanKind; label: string; blurb: string; pro: boolean }[] = [
  { value: "standard",   label: "Standard",      blurb: "Warm-up, wedges, irons, and a final test.",                    pro: false },
  { value: "scoring",    label: "Scoring day",   blurb: "Wedges and short irons, where strokes are saved.", pro: true },
  { value: "striking",   label: "Ball striking", blurb: "Irons through driver, solid contact.",           pro: true },
  { value: "pre-round",  label: "Pre-round",     blurb: "A quick warm-up before you tee off.",            pro: true },
  { value: "play-holes", label: "Play holes",    blurb: "Par 5, par 4, par 3. One ball per shot.",          pro: true },
];

// Which templates each Pro plan uses, in session order, with ball overrides.
const PLAN_BLOCKS: Record<Exclude<PlanKind, "standard">, { ids: string[]; balls?: Record<string, number> }> = {
  // Scoring day: two warm-ups, then one block per club from 50 to 150 yds,
  // moving out a club at a time. No chips under 50 and no club three blocks
  // in a row.
  "scoring": {
    ids: ["warm-1", "warm-3", "sc-50", "sc-75", "sc-100", "sc-9", "sc-8", "sc-7"],
  },
  "striking": {
    ids: ["warm-1", "warm-2", "warm-3", "iron-1", "control-1", "control-2", "iron-2", "tee-1", "tee-2"],
  },
  "pre-round": {
    ids: ["warm-1", "warm-3", "dist-1", "iron-1", "iron-2", "tee-2"],
    balls: { "dist-1": 5, "iron-1": 5, "iron-2": 5, "tee-2": 5 },
  },
  "play-holes": {
    ids: ["warm-1", "warm-2", "warm-3", "dist-1", "p5-tee", "p5-iron", "p5-wedge", "p4-tee", "p4-approach", "p3-flag"],
  },
};

export interface BagClubLike {
  id: string;
  name: string;
}

export interface SwingYards {
  halfSwing: number | null;
  threeQuarterSwing: number | null;
  fullSwing: number | null;
}

// ─── Club resolution ─────────────────────────────────────────────────────────

type Slot =
  | "wedge" | "short-wedge" | "full-wedge" | "short-iron" | "long-iron" | "driving-iron" | "driver"
  | "gap-wedge" | "nine-iron" | "eight-iron" | "seven-iron";

// Canonical club ids, best match first. Learning golfers get hybrids before
// long irons for tee shots since they are easier to hit.
const SLOT_PREFS: Record<Slot, { learning: string[]; experienced: string[] }> = {
  "wedge":        { learning: ["pw", "gw", "sw", "lw"], experienced: ["pw", "gw", "sw", "lw"] },
  "short-wedge":  { learning: ["sw", "gw", "lw", "pw"], experienced: ["sw", "gw", "lw", "pw"] },
  "full-wedge":   { learning: ["pw", "gw", "sw"],       experienced: ["pw", "gw", "sw"] },
  "short-iron":   { learning: ["8i", "9i", "7i", "pw"], experienced: ["8i", "9i", "7i", "pw"] },
  "long-iron":    { learning: ["6i", "7i", "5h", "5i", "4h"], experienced: ["6i", "5i", "7i", "5h", "4i", "4h"] },
  "driving-iron": { learning: ["3h", "4h", "5h", "5w", "4i", "3i"], experienced: ["2i", "3i", "4i", "3h", "4h", "5w"] },
  "driver":       { learning: ["driver", "3w", "5w"],  experienced: ["driver", "3w", "5w"] },
  // Scoring day: one club per block, moving out from the wedges.
  "gap-wedge":    { learning: ["gw", "sw", "pw"], experienced: ["gw", "sw", "pw"] },
  "nine-iron":    { learning: ["9i", "8i", "pw"], experienced: ["9i", "8i", "pw"] },
  "eight-iron":   { learning: ["8i", "9i", "7i"], experienced: ["8i", "9i", "7i"] },
  "seven-iron":   { learning: ["7i", "6i", "5h", "8i"], experienced: ["7i", "6i", "8i"] },
};

// Used when the user has no saved bag yet.
const DEFAULT_CLUB: Record<Slot, string> = {
  "wedge": "Pitching Wedge",
  "short-wedge": "Sand Wedge",
  "full-wedge": "Pitching Wedge",
  "short-iron": "8 Iron",
  "long-iron": "6 Iron",
  "driving-iron": "3 Hybrid",
  "driver": "Driver",
  "gap-wedge": "Gap Wedge",
  "nine-iron": "9 Iron",
  "eight-iron": "8 Iron",
  "seven-iron": "7 Iron",
};

function canonicalFor(club: BagClubLike): CanonicalClub | undefined {
  return CANONICAL_CLUBS.find((c) => c.id === club.id) ?? CANONICAL_CLUBS.find((c) => c.name === club.name);
}

interface ResolvedClub { name: string; id: string | null }

function resolveSlot(slot: Slot, level: PlanLevel, bag: BagClubLike[], avoid: Set<string>): ResolvedClub | null {
  if (bag.length === 0) return { name: DEFAULT_CLUB[slot], id: null };
  const byCanon = new Map<string, BagClubLike>();
  for (const b of bag) {
    const c = canonicalFor(b);
    if (c && !byCanon.has(c.id)) byCanon.set(c.id, b);
  }
  for (const id of SLOT_PREFS[slot][level]) {
    const hit = byCanon.get(id);
    if (hit && !avoid.has(hit.name)) return { name: hit.name, id: hit.id };
  }
  return null;
}

// ─── Block templates ─────────────────────────────────────────────────────────

// "plan": only used by a Pro plan, never by Standard.
type Include = "always" | "full" | "focus" | "plan" | AddOn;

interface Template {
  id: string;
  section: string;
  area: PracticeAreaKey;
  slot: Slot | { same: string };
  avoidSameAs?: string[];
  balls: number;
  include: Include;
  cue: Record<PlanLevel, string>;
  detail: Record<PlanLevel, string>;
  // Scoring day: a carry target from the club's saved yardage for this swing
  // (or the fallback), kept between 50 and 150 yds. Fills {target}.
  target?: { swing: "half" | "three" | "full"; fallback: number };
}

// Play holes tips: how many shots reach the green in regulation on each hole.
const PAR5_TIP = {
  learning: "A par 5 takes three shots to reach the green: tee shot, second shot, then a wedge in. One ball per shot, no do-overs, and play the next one from wherever it went.",
  experienced: "Three shots to hit the green in regulation: tee shot, second shot, wedge in. One ball per shot, no mulligans, play the next shot from wherever it went.",
};
const PAR4_TIP = {
  learning: "A par 4 takes two shots to reach the green: a drive, then a wedge or short iron in. One ball per shot, no do-overs.",
  experienced: "Two shots to hit the green in regulation: drive, then a wedge or short iron in. One ball per shot, no mulligans.",
};
const PAR3_TIP = {
  learning: "A par 3 is one shot to the green. Pick a flag, go through your routine, one ball, no do-overs.",
  experienced: "One shot to the green. Pick a flag, full routine, one ball, no mulligans.",
};

// {half}, {three} and {full} are replaced with the golfer's saved wedge yardages.
const TEMPLATES: Template[] = [
  {
    id: "warm-1", section: "Warm-up", area: "wedges", slot: "wedge", balls: 3, include: "always",
    cue: { learning: "Half swings, just make contact", experienced: "50% swings, loosen up" },
    detail: {
      learning: "Hands go back to about hip height. Don't worry where it goes, just brush the grass.",
      experienced: "No target yet. Feel the club and find clean contact.",
    },
  },
  {
    id: "warm-2", section: "Warm-up", area: "wedges", slot: { same: "warm-1" }, balls: 3, include: "always",
    cue: { learning: "A little bigger swing", experienced: "75% swings" },
    detail: {
      learning: "Hands go back to about shoulder height. Same easy rhythm.",
      experienced: "Same tempo as before, just a longer swing.",
    },
  },
  {
    id: "warm-3", section: "Warm-up", area: "wedges", slot: { same: "warm-1" }, balls: 3, include: "always",
    cue: { learning: "Full swing, stay smooth", experienced: "90% swings" },
    detail: {
      learning: "A full swing doesn't mean a hard swing. Finish facing the target.",
      experienced: "Almost full. Keep it smooth enough to hold your finish.",
    },
  },
  {
    id: "chip-30", section: "Short game", area: "wedges", slot: "short-wedge", balls: 6, include: "plan",
    cue: { learning: "Land it near a close target", experienced: "Carry it 30 yards" },
    detail: {
      learning: "Small swing, like a long putt with a wedge. Pick a spot close by and land it there.",
      experienced: "Pick a landing spot at 30 yards. Short backswing, keep the finish the same length.",
    },
  },
  {
    id: "dist-1", section: "Distance control", area: "wedges", slot: "short-wedge", balls: 6, include: "always",
    cue: { learning: "Land it near the closest flag", experienced: "Carry it {half} yards" },
    detail: {
      learning: "Pick the nearest flag on the range. Try a few swing sizes until one lands close.",
      experienced: "Pick a flag at {half} yards. Same swing length every ball, change nothing but the feel.",
    },
  },
  {
    id: "dist-2", section: "Distance control", area: "wedges", slot: "full-wedge", balls: 6, include: "full",
    cue: { learning: "Land it near a farther flag", experienced: "Carry it {full} yards" },
    detail: {
      learning: "Pick a flag a bit farther out. A smooth full swing is enough.",
      experienced: "Pick a flag at {full} yards. Note where your misses land: short, long, or on line.",
    },
  },
  {
    id: "wedge-ladder", section: "Distance control", area: "wedges", slot: { same: "dist-2" }, balls: 9, include: "plan",
    cue: { learning: "Close flag, middle flag, far flag", experienced: "3 at {half}, 3 at {three}, 3 at {full}" },
    detail: {
      learning: "Three balls to each flag, nearest first. Change the size of your swing, not how hard you swing.",
      experienced: "Half, three-quarter, and full swings with the same club. Same tempo on every one.",
    },
  },
  {
    id: "iron-1", section: "Irons", area: "irons", slot: "short-iron", balls: 10, include: "always",
    cue: { learning: "Pick one flag, aim every ball at it", experienced: "Pick a target, commit to it" },
    detail: {
      learning: "Stand behind the ball and pick your flag before every shot. Aim the clubface first, then your feet.",
      experienced: "Pick a specific spot, not just a direction. Step away and reset if you don't feel committed.",
    },
  },
  {
    id: "iron-approach", section: "Irons", area: "irons", slot: { same: "iron-1" }, balls: 6, include: "focus",
    cue: { learning: "New flag every ball", experienced: "New target every ball, full routine" },
    detail: {
      learning: "On the course you never hit the same shot twice. Switching targets trains your aim.",
      experienced: "Play each ball like an approach shot. Pick the target, picture it, then go.",
    },
  },
  {
    id: "control-1", section: "Control", area: "control", slot: { same: "iron-1" }, balls: 9, include: "control",
    cue: { learning: "New target every ball", experienced: "3 draws, 3 cuts, 3 straight" },
    detail: {
      learning: "Aim at a different flag on each ball. Line up the clubface first, then your feet.",
      experienced: "A draw curves toward your lead side, a cut toward your trail side. Start with the straight ones if it gets messy.",
    },
  },
  {
    id: "control-2", section: "Control", area: "control", slot: { same: "iron-1" }, balls: 6, include: "control",
    cue: { learning: "Hold your finish until it lands", experienced: "3 low, 3 high" },
    detail: {
      learning: "Finish with your belt buckle facing the target and stay there. Balance makes contact better.",
      experienced: "Low: ball back in your stance, shorter finish. High: ball forward, full finish.",
    },
  },
  {
    id: "iron-2", section: "Irons", area: "irons", slot: "long-iron", avoidSameAs: ["iron-1"], balls: 10, include: "always",
    cue: { learning: "Tee it low, sweep it off", experienced: "Pick a target, commit to it" },
    detail: {
      learning: "A low tee makes longer clubs easier. Sweep the ball off the tee, no need to hit down hard.",
      experienced: "Same routine as your short iron. Longer clubs show misses more, so stay committed.",
    },
  },
  {
    id: "tee-1", section: "Tee shots", area: "tee-shots", slot: "driving-iron", avoidSameAs: ["iron-2"], balls: 6, include: "tee-shots",
    cue: { learning: "Aim between two flags", experienced: "Pick a fairway, full routine" },
    detail: {
      learning: "Pretend two flags are the edges of a fairway. Anything between them is a good shot.",
      experienced: "Pre-shot routine: stand behind the ball, pick a line, one practice swing, step in, go.",
    },
  },
  {
    id: "tee-2", section: "Tee shots", area: "tee-shots", slot: "driver", avoidSameAs: ["tee-1"], balls: 6, include: "tee-shots",
    cue: { learning: "Tee it high, smooth swing", experienced: "Pick a fairway, full routine" },
    detail: {
      learning: "Half the ball above the top of the driver. Swing smooth, speed comes later.",
      experienced: "Every ball is a first tee shot. Full routine, pick the fairway, commit.",
    },
  },
  // ── Scoring day: 50 to 150 yds, one club per block ──
  {
    id: "sc-50", section: "Scoring", area: "wedges", slot: "short-wedge", balls: 8, include: "plan",
    target: { swing: "half", fallback: 50 },
    cue: { learning: "Land it near a flag about {target} yards out", experienced: "Carry it {target} yards" },
    detail: {
      learning: "Pick the flag closest to {target} yards. A smaller swing, same easy rhythm. Count how many land near it.",
      experienced: "Pick a flag at {target}. Same swing length every ball and watch where the misses land: short, long, or on line.",
    },
  },
  {
    id: "sc-75", section: "Scoring", area: "wedges", slot: "gap-wedge", avoidSameAs: ["sc-50"], balls: 8, include: "plan",
    target: { swing: "three", fallback: 75 },
    cue: { learning: "Land it near a flag about {target} yards out", experienced: "Carry it {target} yards" },
    detail: {
      learning: "A new club and a farther flag. Hands about shoulder height, smooth finish.",
      experienced: "Three-quarter swing to {target}. Same tempo as the last block, just a longer swing.",
    },
  },
  {
    id: "sc-100", section: "Scoring", area: "wedges", slot: "full-wedge", avoidSameAs: ["sc-50", "sc-75"], balls: 8, include: "plan",
    target: { swing: "full", fallback: 100 },
    cue: { learning: "Pick a flag about {target} yards out", experienced: "Carry it {target} yards, full routine" },
    detail: {
      learning: "A smooth full swing. Pick the flag before every ball and aim the clubface first.",
      experienced: "Full swing to {target}. Play each ball like an approach: pick the flag, picture it, go.",
    },
  },
  {
    id: "sc-9", section: "Scoring", area: "irons", slot: "nine-iron", avoidSameAs: ["sc-100"], balls: 8, include: "plan",
    target: { swing: "full", fallback: 120 },
    cue: { learning: "Pick a flag about {target} yards out", experienced: "Hit the green at {target} yards" },
    detail: {
      learning: "Stand behind the ball and pick your flag. Aim the clubface first, then your feet.",
      experienced: "Pick a flag at {target}. Aim for the fat part of the green, not just the pin.",
    },
  },
  {
    id: "sc-8", section: "Scoring", area: "irons", slot: "eight-iron", avoidSameAs: ["sc-100", "sc-9"], balls: 8, include: "plan",
    target: { swing: "full", fallback: 135 },
    cue: { learning: "Pick a flag about {target} yards out", experienced: "Hit the green at {target} yards" },
    detail: {
      learning: "Same routine with a longer club. A smooth swing is enough to get there.",
      experienced: "Pick a flag at {target}. Commit to the target before you step in.",
    },
  },
  {
    id: "sc-7", section: "Scoring", area: "irons", slot: "seven-iron", avoidSameAs: ["sc-9", "sc-8"], balls: 8, include: "plan",
    target: { swing: "full", fallback: 150 },
    cue: { learning: "Pick a flag about {target} yards out", experienced: "Hit the green at {target} yards" },
    detail: {
      learning: "The longest shot today. Hold your finish until the ball lands.",
      experienced: "Pick a flag at {target}. If this club carries farther, swing it smooth and take some off.",
    },
  },
  // ── Play holes: par 5, par 4, par 3, one ball per shot ──
  {
    id: "p5-tee", section: "Play holes", area: "holes", slot: { same: "tee-2" }, balls: 1, include: "plan",
    cue: { learning: "Par 5: hit it between two flags", experienced: "Par 5: pick a fairway, full routine" },
    detail: { learning: PAR5_TIP.learning, experienced: PAR5_TIP.experienced },
  },
  {
    id: "p5-iron", section: "Play holes", area: "holes", slot: { same: "iron-2" }, balls: 1, include: "plan",
    cue: { learning: "Par 5: second shot, aim at a far green", experienced: "Par 5: long second shot, pick your target" },
    detail: { learning: PAR5_TIP.learning, experienced: PAR5_TIP.experienced },
  },
  {
    id: "p5-wedge", section: "Play holes", area: "holes", slot: { same: "dist-1" }, balls: 1, include: "plan",
    cue: { learning: "Par 5: land it near a flag", experienced: "Par 5: third shot, get it close" },
    detail: { learning: PAR5_TIP.learning, experienced: PAR5_TIP.experienced },
  },
  {
    id: "p4-tee", section: "Play holes", area: "holes", slot: { same: "tee-2" }, balls: 1, include: "plan",
    cue: { learning: "Par 4: hit it between two flags", experienced: "Par 4: pick a fairway, full routine" },
    detail: { learning: PAR4_TIP.learning, experienced: PAR4_TIP.experienced },
  },
  {
    id: "p4-approach", section: "Play holes", area: "holes", slot: { same: "dist-1" }, balls: 1, include: "plan",
    cue: { learning: "Par 4: wedge or short iron, aim at a flag", experienced: "Par 4: wedge or short iron, get it close" },
    detail: { learning: PAR4_TIP.learning, experienced: PAR4_TIP.experienced },
  },
  {
    id: "p3-flag", section: "Play holes", area: "holes", slot: { same: "iron-1" }, balls: 1, include: "plan",
    cue: { learning: "Par 3: aim at a flag", experienced: "Par 3: pick a flag, full routine" },
    detail: { learning: PAR3_TIP.learning, experienced: PAR3_TIP.experienced },
  },
];

// Which blocks a focus pulls in, and how many extra balls they get.
const FOCUS_BOOST: Record<Exclude<PlanFocus, "putting">, { ids: string[]; extra: number }> = {
  "tee-shots":  { ids: ["tee-1", "tee-2"], extra: 3 },
  "approach":   { ids: ["iron-approach"], extra: 0 },
  "short-game": { ids: ["dist-1", "dist-2"], extra: 3 },
};

function fill(text: string, yards: { half: number; three: number; full: number }, target?: number): string {
  return text
    .replace(/\{target\}/g, String(target ?? yards.full))
    .replace(/\{half\}/g, String(yards.half))
    .replace(/\{three\}/g, String(yards.three))
    .replace(/\{full\}/g, String(yards.full));
}

const roundTo5 = (n: number) => Math.round(n / 5) * 5;

// Scoring day targets stay between 50 and 150 yds.
const SCORING_MIN = 50;
const SCORING_MAX = 150;

function scoringTarget(t: Template, club: ResolvedClub, yardages: Record<string, SwingYards>): number | undefined {
  if (!t.target) return undefined;
  const y = club.id ? yardages[club.id] : undefined;
  const saved = t.target.swing === "half" ? y?.halfSwing : t.target.swing === "three" ? y?.threeQuarterSwing : y?.fullSwing;
  const yds = saved ? roundTo5(saved) : t.target.fallback;
  return Math.max(SCORING_MIN, Math.min(SCORING_MAX, yds));
}

// The final test on Standard sessions. The club only depends on the bag, so
// it stays the same from session to session.
export function finalTestBlock(level: PlanLevel, bag: BagClubLike[], yardages: Record<string, SwingYards>): PracticeBlock | null {
  const others = clubLadder(bag).clubs.filter((c) => canonicalFor({ id: c.id ?? "", name: c.name })?.id !== "driver");
  const club = resolveSlot("short-iron", level, bag, new Set()) ?? others[Math.floor(others.length / 2)];
  if (!club) return null;
  const carry = club.id ? yardages[club.id]?.fullSwing : null;
  return {
    id: FINAL_TEST_ID,
    section: "Final test",
    area: "irons",
    club: club.name,
    balls: FINAL_TEST.balls,
    unit: "balls",
    cue: "Same target, every ball",
    detail: "Pick one flag and hit all 6 balls at it. It's the same test every session, so you can see if your practice is working.",
    score: { need: FINAL_TEST.need, radius: FINAL_TEST.radius },
    ...(carry ? { yards: Math.round(carry) } : {}),
  };
}

export function buildPlan(
  opts: PlanOptions,
  bag: BagClubLike[],
  yardages: Record<string, SwingYards> = {},
): PracticeBlock[] {
  if ((opts.plan ?? "standard") !== "standard") return planBlocks(opts, bag, yardages);
  const test = finalTestBlock(opts.level, bag, yardages);
  if (!test) return planBlocks(opts, bag, yardages);
  return [...planBlocks(opts, bag, yardages, test.balls), test];
}

// `reserved`: balls the final test takes out of the golfer's total.
function planBlocks(
  opts: PlanOptions,
  bag: BagClubLike[],
  yardages: Record<string, SwingYards>,
  reserved = 0,
): PracticeBlock[] {
  const planKind = opts.plan ?? "standard";
  const proPlan = planKind === "standard" ? null : PLAN_BLOCKS[planKind];
  // Built for you and practice balance shape the Standard plan only; Pro
  // plans are fixed so they stay predictable.
  const boost = !proPlan && opts.focus && opts.focus !== "putting" ? FOCUS_BOOST[opts.focus] : null;
  const balance = !proPlan && opts.length === "quick" && opts.balance && !opts.addOns.includes(opts.balance) ? opts.balance : null;
  const picked = new Map<string, ResolvedClub>();
  const byId = new Map<string, PracticeBlock>();
  const templateOf = new Map<string, { t: Template; club: ResolvedClub }>();
  const bagWedges = wedgesInBag(bag);

  for (const t of TEMPLATES) {
    const boosted = !!boost && boost.ids.includes(t.id);
    const balanced = !!balance && t.include === balance;
    const included = proPlan
      ? proPlan.ids.includes(t.id)
      : t.include === "always" ||
        (t.include === "full" && opts.length === "full") ||
        ((t.include === "control" || t.include === "tee-shots") &&
          (opts.addOns.includes(t.include) || opts.length === "full")) ||
        boosted ||
        balanced;

    // Resolve the club even for skipped blocks so "same club" references work.
    let club: ResolvedClub | null;
    if (typeof t.slot === "object") {
      club = picked.get(t.slot.same) ?? null;
    } else {
      const avoid = new Set((t.avoidSameAs ?? []).map((id) => picked.get(id)?.name).filter(Boolean) as string[]);
      club = resolveSlot(t.slot, opts.level, bag, avoid);
    }
    if (club) picked.set(t.id, club);
    if (!included || !club) continue;

    const yds = yardsFor(club, yardages);
    const target = scoringTarget(t, club, yardages);
    templateOf.set(t.id, { t, club });

    // "Wedge" blocks: the golfer picks which wedge from their own bag. The
    // warm-ups share warm-1's club, so they share its pick too.
    const group = typeof t.slot === "object" ? t.slot.same : t.id;
    const groupSlot = group === t.id ? t.slot : TEMPLATES.find((x) => x.id === group)?.slot;
    let wedges: WedgeOption[] | undefined;
    if ((groupSlot === "wedge" || groupSlot === "full-wedge") && bagWedges.some((w) => w.name === club.name)) {
      const avoid = new Set((t.avoidSameAs ?? []).map((id) => picked.get(id)?.name).filter(Boolean) as string[]);
      const pool = bagWedges.filter((w) => w.name === club.name || !avoid.has(w.name));
      if (pool.length > 1) {
        // The planned club first, then the rest from most loft down to least.
        wedges = [club, ...pool.filter((w) => w.name !== club.name)].map((w) => {
          const wy = yardsFor(w, yardages);
          const wt = scoringTarget(t, w, yardages);
          return {
            club: w.name,
            label: WEDGE_LABEL[canonicalFor({ id: w.id ?? "", name: w.name })?.id ?? ""] ?? w.name,
            cue: fill(t.cue[opts.level], wy, wt),
            detail: fill(t.detail[opts.level], wy, wt),
            ...(wt ? { yards: wt } : {}),
          };
        });
      }
    }

    byId.set(t.id, {
      id: t.id,
      section: t.section,
      area: t.area,
      club: club.name,
      balls: proPlan?.balls?.[t.id] ?? t.balls + (boosted ? boost!.extra : 0),
      unit: "balls",
      cue: fill(t.cue[opts.level], yds, target),
      detail: fill(t.detail[opts.level], yds, target),
      forYou: boosted || balanced || undefined,
      ...(target ? { yards: target } : {}),
      ...(wedges ? { wedges, wedgeGroup: group } : {}),
    });
  }
  // Pro plans list their blocks in session order; Standard follows template order.
  const blocks = proPlan
    ? (proPlan.ids.map((id) => byId.get(id)).filter(Boolean) as PracticeBlock[])
    : Array.from(byId.values());
  // Play holes is one ball per shot, so it keeps its own counts.
  if (!opts.targetBalls || planKind === "play-holes") return blocks;

  // Golfer's bucket: scale every block to match, then split any block over
  // MAX_BLOCK_BALLS into smaller blocks that move through nearby clubs so
  // nobody hits 30 balls with one club.
  const counts = scaleCounts(blocks, opts.targetBalls, reserved);
  if (planKind === "scoring") return scoringLaps(blocks, counts);
  const ladder = clubLadder(bag);
  const used = new Set(blocks.map((b) => b.club));
  const out: PracticeBlock[] = [];
  blocks.forEach((b, i) => {
    const pieces = splitCount(counts[i]);
    const meta = templateOf.get(b.id);
    let prev = meta?.club;
    pieces.forEach((balls, k) => {
      if (k === 0 || !meta) {
        out.push({ ...b, id: k === 0 ? b.id : `${b.id}-${k + 1}`, balls });
        return;
      }
      const id = `${b.id}-${k + 1}`;
      // Pieces after the first move to a new club, so they lose the wedge pick.
      const base: PracticeBlock = { ...b, wedges: undefined, wedgeGroup: undefined };
      // Driver blocks: the second block is a tight fairway, safe club first.
      if (meta.club.name === ladder.driver?.name || b.club === "Driver") {
        const safe = k === 1 ? safeClub(ladder, b.club) : null;
        if (safe) {
          out.push({
            ...base, id, balls, club: safe.name, altClub: b.club,
            cue: TIGHT_FAIRWAY.cue[opts.level],
            detail: TIGHT_FAIRWAY.detail[opts.level],
          });
          return;
        }
        out.push({ ...base, id, balls });
        return;
      }
      const club = nextClub(ladder, prev ?? meta.club, used, b.area);
      used.add(club.name);
      prev = club;
      const yds = yardsFor(club, yardages);
      out.push({
        ...base, id, balls, club: club.name,
        cue: fill(meta.t.cue[opts.level], yds),
        detail: fill(meta.t.detail[opts.level], yds),
      });
    });
  });
  return out;
}

// Scoring day with a big bucket: instead of splitting a block onto another
// club, the target blocks run again as laps, out to 150 then back in to 50,
// so every block keeps its club and number and no club shows up three times
// in a row. Warm-ups stay as they are.
function scoringLaps(blocks: PracticeBlock[], counts: number[]): PracticeBlock[] {
  const warm = blocks.map((b, i) => ({ b, n: counts[i] })).filter((x) => x.b.section === "Warm-up");
  const work = blocks.map((b, i) => ({ b, n: counts[i] })).filter((x) => x.b.section !== "Warm-up");
  const laps = Math.max(1, ...work.map((x) => Math.ceil(x.n / MAX_BLOCK_BALLS)));
  const out: PracticeBlock[] = warm.map(({ b, n }) => ({ ...b, balls: n }));
  for (let lap = 0; lap < laps; lap++) {
    const order = lap % 2 === 0 ? work : [...work].reverse();
    for (const { b, n } of order) {
      const balls = Math.floor(n / laps) + (lap < n % laps ? 1 : 0);
      if (balls <= 0) continue;
      out.push({ ...b, id: lap === 0 ? b.id : `${b.id}-${lap + 1}`, balls });
    }
  }
  return out;
}

const WEDGE_LABEL: Record<string, string> = { pw: "PW", gw: "GW", sw: "SW", lw: "LW" };
const WEDGE_ORDER = ["pw", "gw", "sw", "lw"];

export function wedgeLabel(canonicalId: string): string | undefined {
  return WEDGE_LABEL[canonicalId];
}

// The golfer's own pitching, gap, sand and lob wedges, in that order.
function wedgesInBag(bag: BagClubLike[]): ResolvedClub[] {
  const out: ResolvedClub[] = [];
  for (const id of WEDGE_ORDER) {
    const hit = bag.find((b) => canonicalFor(b)?.id === id);
    if (hit && !out.some((w) => w.name === hit.name)) out.push({ name: hit.name, id: hit.id });
  }
  return out;
}

// Applies a wedge pick to a block and to the blocks after it that share its
// club (the warm-ups), so the club, cue and target all follow the pick.
export function pickWedge(blocks: PracticeBlock[], index: number, club: string): PracticeBlock[] {
  const group = blocks[index]?.wedgeGroup;
  return blocks.map((b, i) => {
    if (i !== index && !(group && i > index && b.wedgeGroup === group)) return b;
    const opt = b.wedges?.find((w) => w.club === club);
    if (!opt) return b;
    const next: PracticeBlock = { ...b, club: opt.club, cue: opt.cue, detail: opt.detail, yards: opt.yards };
    if (!next.yards) delete next.yards;
    return next;
  });
}

// Wedge targets come from the golfer's saved yardages for that club.
export function wedgeYards(club: BagClubLike, yardages: Record<string, SwingYards>) {
  return yardsFor(club, yardages);
}

function yardsFor(club: ResolvedClub, yardages: Record<string, SwingYards>) {
  const y = club.id ? yardages[club.id] : undefined;
  return {
    half: y?.halfSwing ? roundTo5(y.halfSwing) : 50,
    three: y?.threeQuarterSwing ? roundTo5(y.threeQuarterSwing) : 70,
    full: y?.fullSwing ? roundTo5(y.fullSwing) : 90,
  };
}

const TIGHT_FAIRWAY = {
  cue: {
    learning: "Tight fairway: hit your safe club",
    experienced: "Tight fairway: driver or your safe club",
  } as Record<PlanLevel, string>,
  detail: {
    learning: "Pick two targets about 30 yards apart and pretend that's the fairway. Your safe club is easier to keep in play than driver. Tap Swap if you want driver instead. Count how many stay between your targets.",
    experienced: "Pick two targets about 30 yards apart as your fairway. Hit the club you'd trust on a tight hole. Swap to driver if that's your play. Count how many finish between your targets.",
  } as Record<PlanLevel, string>,
};

// ─── Ball totals ─────────────────────────────────────────────────────────────

const WARM_UP_MIN = 3;
const WARM_UP_MAX = 5;
const MAX_BLOCK_BALLS = 12;

// Ball counts that add up to exactly `target`, keeping each block's share of
// the session. Warm-ups grow a little (3 to 5 balls); every other block keeps
// at least 1. `reserved` balls go to the final test; when that leaves too few
// for a small bucket, the warm-ups shrink.
function scaleCounts(blocks: PracticeBlock[], target: number, reserved = 0): number[] {
  const t = Math.round(Math.max(MIN_TARGET_BALLS, Math.min(MAX_TARGET_BALLS, target))) - reserved;
  const isWarm = (b: PracticeBlock) => b.section === "Warm-up";
  const canScale = (b: PracticeBlock) => b.unit === "balls" && b.area !== "holes";
  const base = blocks.filter(canScale).reduce((s, b) => s + b.balls, 0);
  if (base === 0) return blocks.map((b) => b.balls);
  const factor = (t - (totalBalls(blocks) - base)) / base;

  const counts = blocks.map((b) =>
    !canScale(b) ? b.balls : isWarm(b) ? Math.max(WARM_UP_MIN, Math.min(WARM_UP_MAX, Math.round(b.balls * factor))) : 0,
  );
  const rest = blocks.map((b, i) => (canScale(b) && !isWarm(b) ? i : -1)).filter((i) => i >= 0);
  if (rest.length === 0) return counts;
  for (let over = counts.reduce((s, n) => s + n, 0) + rest.length - t; over > 0; over--) {
    let big = -1;
    blocks.forEach((b, i) => { if (canScale(b) && isWarm(b) && counts[i] > 1 && (big === -1 || counts[i] > counts[big])) big = i; });
    if (big === -1) break;
    counts[big]--;
  }
  const room = Math.max(rest.length, t - counts.reduce((s, n) => s + n, 0));
  const restBase = rest.reduce((s, i) => s + blocks[i].balls, 0);

  // Largest remainder: floor each share, then hand out the leftover balls
  // to the blocks that lost the most in rounding.
  const shares = rest.map((i) => (blocks[i].balls * room) / restBase);
  const got = shares.map((x) => Math.max(1, Math.floor(x)));
  let left = room - got.reduce((s, n) => s + n, 0);
  const order = shares.map((x, k) => ({ k, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) got[order[j].k]++;
  while (left < 0) {
    let big = -1;
    got.forEach((n, k) => { if (n > 1 && (big === -1 || n > got[big])) big = k; });
    if (big === -1) break;
    got[big]--;
    left++;
  }
  rest.forEach((i, k) => { counts[i] = got[k]; });
  return counts;
}

// Split a count into near even blocks of at most MAX_BLOCK_BALLS.
function splitCount(n: number): number[] {
  const parts = Math.max(1, Math.ceil(n / MAX_BLOCK_BALLS));
  return Array.from({ length: parts }, (_, k) => Math.floor(n / parts) + (k < n % parts ? 1 : 0));
}

// A typical bag, used when the golfer hasn't saved one yet.
const DEFAULT_LADDER = ["sw", "gw", "pw", "9i", "8i", "7i", "6i", "5i", "4h", "3h", "3w", "driver"];

interface Ladder { clubs: ResolvedClub[]; types: Map<string, string>; driver: ResolvedClub | null }

// The golfer's clubs from most loft to least (default clubs for an empty bag).
function clubLadder(bag: BagClubLike[]): Ladder {
  const rows = bag.length
    ? bag.map((b) => ({ c: canonicalFor(b), r: { name: b.name, id: b.id } as ResolvedClub })).filter((x) => x.c)
    : CANONICAL_CLUBS.filter((c) => DEFAULT_LADDER.includes(c.id)).map((c) => ({ c, r: { name: c.name, id: null } as ResolvedClub }));
  rows.sort((a, b) => a.c!.sortOrder - b.c!.sortOrder);
  const types = new Map<string, string>();
  rows.forEach((x) => types.set(x.r.name, x.c!.type));
  const driver = rows.find((x) => x.c!.id === "driver")?.r ?? null;
  return { clubs: rows.map((x) => x.r), types, driver };
}

// The next club after `from` toward less loft, skipping driver. Wedge work
// stays on wedges, and woods are only used for tee shot work. Among the next few clubs, one not used yet in the
// session comes first so each block feels fresh. At the long end of the bag
// it works back up from the starting club.
const NEARBY = 3;

function nextClub(ladder: Ladder, from: ResolvedClub, used: Set<string>, area?: PracticeAreaKey): ResolvedClub {
  const fits = (c: ResolvedClub) => {
    const type = ladder.types.get(c.name);
    if (area === "wedges") return type === "wedge";
    return area === "tee-shots" || type !== "wood";
  };
  const pool = ladder.clubs.filter((c) => c.name !== ladder.driver?.name && (c.name === from.name || fits(c)));
  const at = pool.findIndex((c) => c.name === from.name);
  if (at === -1) return from;
  const down = pool.slice(at + 1, at + 1 + NEARBY);
  const up = pool.slice(Math.max(0, at - NEARBY), at).reverse();
  return down.find((c) => !used.has(c.name)) ?? down[0] ?? up.find((c) => !used.has(c.name)) ?? up[0] ?? from;
}

// The longest club after driver, for tight tee shots.
function safeClub(ladder: Ladder, driverName: string): ResolvedClub | null {
  const pool = ladder.clubs.filter((c) => c.name !== driverName && c.name !== ladder.driver?.name);
  return pool.length ? pool[pool.length - 1] : null;
}

export function totalBalls(blocks: PracticeBlock[]): number {
  return blocks.filter((b) => b.unit === "balls").reduce((s, b) => s + b.balls, 0);
}

// About 50 seconds a ball at a relaxed range pace, rounded to 5 minutes.
export function estimateMinutes(blocks: PracticeBlock[]): number {
  return Math.max(10, roundTo5((totalBalls(blocks) * 50) / 60));
}

// ─── Built for you (Pro) ─────────────────────────────────────────────────────

export interface RoundStats {
  gir?: number;        // percent
  fairways?: number;   // percent
  putts?: number;      // per round
  upAndDowns?: number; // count
}

// Same thresholds as recommendGoal in drills.ts, but keeps which stat won so
// the session can target it and say why in plain words.
// `reason` is the Pro line; `stat` is the plain number used in the free prompt.
export function pickFocus(stats?: RoundStats): { focus: PlanFocus; reason: string; stat: string } | null {
  if (!stats) return null;
  const c: { focus: PlanFocus; severity: number; reason: string; stat: string }[] = [];
  if (stats.fairways !== undefined)
    c.push({ focus: "tee-shots", severity: 60 - stats.fairways, reason: `${stats.fairways}% of fairways last round. Extra tee shots today.`, stat: `You hit ${stats.fairways}% of fairways last round` });
  if (stats.gir !== undefined)
    c.push({ focus: "approach", severity: 65 - stats.gir, reason: `${stats.gir}% of greens last round. Extra approach shots today.`, stat: `You hit ${stats.gir}% of greens last round` });
  if (stats.putts !== undefined)
    c.push({ focus: "putting", severity: (stats.putts - 32) * 1.5, reason: `${stats.putts} putts last round. The putting green will help most today.`, stat: `You had ${stats.putts} putts last round` });
  if (stats.upAndDowns !== undefined && stats.gir !== undefined) {
    const missed = Math.round((1 - stats.gir / 100) * 18);
    if (missed > 0) {
      const made = Math.min(stats.upAndDowns, missed);
      const rate = Math.round((made / missed) * 100);
      c.push({ focus: "short-game", severity: (50 - rate) * 0.6, reason: `${made} of ${missed} up and downs last round. Extra wedge work today.`, stat: `You got up and down ${made} of ${missed} times last round` });
    }
  }
  const worst = c.filter((x) => x.severity > 0).sort((a, b) => b.severity - a.severity)[0];
  return worst ? { focus: worst.focus, reason: worst.reason, stat: worst.stat } : null;
}

// ─── Practice areas and balance (Pro) ────────────────────────────────────────

const SECTION_AREA: Record<string, PracticeAreaKey> = {
  "Warm-up": "wedges",
  "Short game": "wedges",
  "Distance control": "wedges",
  "Irons": "irons",
  "Control": "control",
  "Tee shots": "tee-shots",
  "Play holes": "holes",
};

function areaOfBlock(b: PracticeBlock): PracticeAreaKey | null {
  if (b.short) return null; // putting and chipping blocks aren't range areas
  if (b.area) return b.area;
  if (SECTION_AREA[b.section]) return SECTION_AREA[b.section];
  const c = canonicalFor({ id: "", name: b.club });
  if (!c) return null;
  if (c.type === "wedge") return "wedges";
  if (c.type === "iron" || c.type === "hybrid") return "irons";
  return "tee-shots";
}

// Distinct areas covered by the blocks a golfer actually finished. The par 5
// and par 4 tee shots in Play holes count as tee shot work too. h1-tee and
// h2-tee are the old hole ids, kept so a run started before the par 5, 4, 3
// layout still gets credit when it finishes.
const TEE_SHOT_HOLE_IDS = new Set(["p5-tee", "p4-tee", "h1-tee", "h2-tee"]);

export function areasOf(blocks: PracticeBlock[]): PracticeAreaKey[] {
  const out = new Set<PracticeAreaKey>();
  for (const blk of blocks) {
    const a = areaOfBlock(blk);
    if (!a) continue;
    out.add(a);
    if (a === "holes" && TEE_SHOT_HOLE_IDS.has(blk.id)) out.add("tee-shots");
  }
  return Array.from(out);
}

export interface TrackedSession {
  completedAt: string;
  practiceAreas?: string[];
}

const AREA_WORDS: Record<AddOn, string> = { "tee-shots": "tee shot", "control": "shot control" };
const NEGLECT_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

// The optional area (tee shots or control) a golfer has skipped longest.
// Needs at least 3 sessions recorded with areas, so new users aren't nagged.
export function pickNeglected(sessions: TrackedSession[], now = Date.now()): { addOn: AddOn; line: string } | null {
  const tracked = sessions
    .filter((s) => Array.isArray(s.practiceAreas))
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  if (tracked.length < 3) return null;
  const oldest = new Date(tracked[tracked.length - 1].completedAt).getTime();

  const candidates = (["tee-shots", "control"] as AddOn[]).map((addOn) => {
    const idx = tracked.findIndex((s) => s.practiceAreas!.includes(addOn));
    if (idx === -1) {
      return { addOn, never: true, days: Math.floor((now - oldest) / DAY_MS), line: `No ${AREA_WORDS[addOn]} work in your last ${tracked.length} sessions` };
    }
    const days = Math.floor((now - new Date(tracked[idx].completedAt).getTime()) / DAY_MS);
    return { addOn, never: false, days, line: `No ${AREA_WORDS[addOn]} work in ${days} days` };
  });
  const worst = candidates
    .filter((c) => c.never || c.days >= NEGLECT_DAYS)
    .sort((a, b) => b.days - a.days)[0];
  return worst ? { addOn: worst.addOn, line: worst.line } : null;
}

// ─── Saved session conversion ────────────────────────────────────────────────

// A stored score setting, checked and kept inside the block's ball count.
// Returns { score } so it can be spread onto a block, or null.
export function cleanScore(raw: unknown, balls: number): { score: BlockScore } | null {
  if (!raw || typeof raw !== "object" || !(balls >= 1)) return null;
  const r = raw as Record<string, unknown>;
  const need = typeof r.need === "number" && Number.isFinite(r.need) ? Math.round(r.need) : NaN;
  if (!(need >= 1)) return null;
  const target = typeof r.target === "string" ? r.target.trim().slice(0, 60) : "";
  // Yards on full swing blocks (3, 5, 10, 15), feet on putting and chipping blocks (3, 6, 10).
  const sizes: number[] = [...CIRCLE_SIZES, ...CHIP_CIRCLES_FT];
  const radius = sizes.includes(r.radius as number) ? (r.radius as number) : undefined;
  // Fairway width in yards, and an optional carry window that goes with it.
  const fw = typeof r.fairway === "number" && Number.isFinite(r.fairway) ? Math.round(r.fairway) : NaN;
  const fairway = fw >= MIN_FAIRWAY && fw <= MAX_FAIRWAY ? fw : undefined;
  const c = r.carry && typeof r.carry === "object" ? (r.carry as Record<string, unknown>) : null;
  const cmin = c && typeof c.min === "number" && Number.isFinite(c.min) ? Math.round(c.min) : NaN;
  const cmax = c && typeof c.max === "number" && Number.isFinite(c.max) ? Math.round(c.max) : NaN;
  const carry = fairway && cmin >= 1 && cmax <= MAX_TARGET_YARDS && cmin < cmax ? { min: cmin, max: cmax } : undefined;
  return {
    score: {
      need: Math.min(need, Math.round(balls)),
      ...(target ? { target } : {}),
      ...(fairway ? { fairway } : radius ? { radius } : {}),
      ...(carry ? { carry } : {}),
      ...(r.updown === true ? { updown: true } : {}),
      ...(r.streak === true ? { streak: true } : {}),
    },
  };
}

// A stored target yardage, a whole number of yards in a sane range, or nothing.
export const MAX_TARGET_YARDS = 400;
export function cleanYards(raw: unknown): { yards: number } | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const y = Math.round(raw);
  return y >= 1 && y <= MAX_TARGET_YARDS ? { yards: y } : null;
}

// A stored Wedge pick: the golfer's wedges with a cue and target for each.
// Kept only when the block's own club is one of them, so the runner can't
// open on a club that isn't in the list.
export function cleanWedges(raw: unknown, group: unknown, club: string): { wedges: WedgeOption[]; wedgeGroup?: string } | null {
  if (!Array.isArray(raw)) return null;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const wedges = raw.slice(0, 8).flatMap((x): WedgeOption[] => {
    if (!x || typeof x !== "object") return [];
    const r = x as Record<string, unknown>;
    const name = str(r.club, 40), cue = str(r.cue, 200);
    if (!name || !cue) return [];
    return [{ club: name, label: str(r.label, 40) || name, cue, detail: str(r.detail, 600), ...(cleanYards(r.yards) ?? {}) }];
  });
  if (wedges.length < 2 || !wedges.some((w) => w.club === club)) return null;
  const g = str(group, 40);
  return { wedges, ...(g ? { wedgeGroup: g } : {}) };
}

// What a block is called in a list: "Wedge" when the golfer picks which one.
export function clubTitle(b: { club: string; wedges?: unknown[] }): string {
  return b.wedges?.length ? "Wedge" : b.club;
}

// Blocks are stored in favorites as SessionDrill rows so the existing tables
// keep working: cue goes in drillName, the tip in description.
export function blocksToDrills(blocks: PracticeBlock[]): SessionDrill[] {
  return blocks.map((b) => ({
    id: b.id,
    club: b.club,
    drillName: b.cue,
    description: b.detail ?? "",
    balls: b.balls,
    unit: b.unit,
    type: "drill",
    section: b.section,
    ...(b.aid ? { aid: b.aid } : {}),
    ...(b.score ? { score: b.score } : {}),
    ...(b.yards ? { yards: b.yards } : {}),
    ...(b.random ? { random: withoutSeed(b.random) } : {}),
    ...(b.short ? { short: b.short } : {}),
    ...(b.setSize ? { setSize: b.setSize } : {}),
    ...(b.sim ? { sim: true } : {}),
    ...(b.wedges?.length ? { wedges: b.wedges, ...(b.wedgeGroup ? { wedgeGroup: b.wedgeGroup } : {}) } : {}),
  }));
}

const LEGACY_SECTION: Record<string, string> = {
  "Warm Up": "Warm-up",
  "Skill": "Skill",
  "Transfer": "On course",
  "Challenge": "Challenge",
  "Test": "Test",
};

// Older generated favorites and Pro custom sessions run in the same block
// view. Their long descriptions move behind the Tip button.
export function drillsToBlocks(drills: SessionDrill[]): PracticeBlock[] {
  return drills.map((d) => {
    const club = !d.club || d.club === "Mixed" ? "Your choice" : d.club === "Warm Up" ? "Any club" : d.club;
    return {
      id: d.id,
      section: d.section ?? LEGACY_SECTION[phaseOf(d)] ?? "Practice",
      club,
      balls: d.balls,
      unit: d.unit ?? "balls",
      cue: d.drillName || "Hit to a target",
      detail: d.description || undefined,
      ...(d.aid ? { aid: d.aid } : {}),
      ...(cleanScore(d.score, d.balls) ?? {}),
      ...(cleanYards(d.yards) ?? {}),
      ...(cleanRandom(d.random) ?? {}),
      ...(cleanShort(d.short) ?? {}),
      ...(cleanSetSize(d.setSize, d.short) ?? {}),
      ...(d.sim === true ? { sim: true } : {}),
      ...(cleanWedges(d.wedges, d.wedgeGroup, club) ?? {}),
    };
  });
}

// ─── Level ───────────────────────────────────────────────────────────────────

// Handicap 20+ (or "new"/"casual" self-rating) reads as learning.
export function levelFrom(handicap?: number, selfLevel?: string | null): PlanLevel {
  if (handicap !== undefined && !Number.isNaN(handicap)) return handicap >= 20 ? "learning" : "experienced";
  if (selfLevel === "new" || selfLevel === "casual") return "learning";
  if (selfLevel === "regular" || selfLevel === "competitive") return "experienced";
  return "learning";
}
