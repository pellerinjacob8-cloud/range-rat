import type { BlockScore, ChipLie } from "./drills";
import type { PracticeBlock } from "./practicePlan";
import { quizClubs, quizSkill, splitEven, type QuizSkill } from "./quizPlan";
import { CHIP_CIRCLES_FT, LAG_CIRCLE_FT, MAX_SET_SIZE, distLabel, passBalls, ruleTag, setsOf, splitSets } from "./shortGame";

// The Putting and Chipping quizzes. Chipping: balls in hand, time or total
// balls, where from, and one goal in, a list of blocks out. Putting: balls in
// hand, time or total putts and one goal, always the same five part session.
// They are the same putting and chipping blocks the session builder makes,
// scored once per set.

export type ShortQuizKind = "putt" | "chip";
export type ShortZone = "short" | "mid" | "long";
export type ChipGoal = "landing" | "contact" | "updown" | "ladder" | "pressure";
export type PuttGoal = "lag" | "make" | "streak";

export interface ShortQuizAnswers {
  inHand: number;   // balls the golfer hits before picking them up: the set size
  minutes?: number; // one of the two, never both
  balls?: number;
  zones: ShortZone[]; // chipping only
  lies: ChipLie[];    // chipping only
  goal: ChipGoal | PuttGoal;
  radius: number;   // chipping circle in feet
}

export interface ShortQuizSession {
  blocks: PracticeBlock[];
  label: string;
  balls: number;
  minutes: number;
}

export const IN_HAND = [3, 5, 10];
export interface SizePicks { picks: number[]; min: number; max: number }
// Putting starts at 30 putts, the fewest that fit all five parts.
export const SHORT_SIZES: Record<ShortQuizKind, { minutes: SizePicks; balls: SizePicks }> = {
  putt: { minutes: { picks: [15, 25, 35, 45], min: 15, max: 100 }, balls: { picks: [30, 50, 70, 90], min: 30, max: 200 } },
  chip: { minutes: { picks: [15, 30, 45, 60], min: 10, max: 120 }, balls: { picks: [30, 50, 75, 100], min: 10, max: 200 } },
};
export const DEFAULT_CIRCLE = 6;
const MAX_WORK_BLOCKS = 10;

export const ZONES: { value: ShortZone; label: string; sub: string }[] = [
  { value: "short", label: "Short chips", sub: "5 to 15 yds" },
  { value: "mid", label: "Pitches", sub: "15 to 40 yds" },
  { value: "long", label: "Long pitches", sub: "40 to 60 yds" },
];

interface GoalInfo { value: ChipGoal | PuttGoal; label: string; sub: string; session: string }
export const SHORT_GOALS: Record<ShortQuizKind, GoalInfo[]> = {
  chip: [
    { value: "landing", label: "Landing spot", sub: "Land it on your spot, finish in the circle", session: "Landing spot session" },
    { value: "contact", label: "Contact", sub: "Clean strikes, no score", session: "Chipping contact session" },
    { value: "updown", label: "Up and downs", sub: "Chip it, then hole the putt", session: "Up and down session" },
    { value: "ladder", label: "Distance ladder", sub: "One club, step back each time", session: "Chipping ladder session" },
    { value: "pressure", label: "Pressure", sub: "Same circle, higher pass marks", session: "Chipping pressure session" },
  ],
  putt: [
    { value: "lag", label: "Lag ladder", sub: "20, 30 and 40 ft, stop it inside 3 ft", session: "Lag putting session" },
    { value: "make", label: "Make it from 3 ft", sub: "All the way around the hole", session: "3 foot putting session" },
    { value: "streak", label: "10 in a row", sub: "From 3 ft. A miss starts it over. 5 in a short session", session: "In a row putting session" },
  ],
};

export function goalInfo(kind: ShortQuizKind, goal: string): GoalInfo | undefined {
  return SHORT_GOALS[kind].find((g) => g.value === goal);
}

// ─── Size ────────────────────────────────────────────────────────────────────

// Hitting them and going to get them. An up and down takes a putt as well.
function secondsPerBall(kind: ShortQuizKind, goal?: string): number {
  return kind === "putt" ? 30 : goal === "updown" ? 60 : 40;
}

/** Balls for the answers: the exact number asked for, or whole sets that fit the time. */
export function shortQuizBalls(kind: ShortQuizKind, a: Pick<ShortQuizAnswers, "inHand" | "minutes" | "balls"> & { goal?: string }): number {
  if (a.balls) return a.balls;
  // Putting splits the total into its five parts, so it doesn't need whole sets
  if (kind === "putt") return Math.round(((a.minutes ?? SHORT_SIZES.putt.minutes.min) * 60) / secondsPerBall(kind));
  const fit = ((a.minutes ?? SHORT_SIZES[kind].minutes.min) * 60) / secondsPerBall(kind, a.goal);
  return Math.max(1, Math.round(fit / a.inHand)) * a.inHand;
}

/** "6 sets of 5", "6 sets of 5, last set 2", "1 set of 5". */
export function setsLine(balls: number, size: number): string {
  const sets = splitSets(balls, size);
  const last = sets[sets.length - 1];
  if (sets.length === 1) return `1 set of ${last}`;
  if (last === size) return `${sets.length} sets of ${size}`;
  return `${sets.length - 1} ${sets.length === 2 ? "set" : "sets"} of ${size}, then a last set of ${last}`;
}

// ─── Words ───────────────────────────────────────────────────────────────────

const CHIP_CUES: Record<ChipGoal, string[]> = {
  landing: ["Pick a landing spot. Land it there.", "Same spot every ball. Watch it roll out.", "See it land, then hit it."],
  contact: ["Brush the ground after the ball.", "Weight on your front foot, hold the finish.", "Quiet hands, turn your chest through."],
  updown: ["Chip it close, then hole the putt.", "Pick the side that leaves an easy putt.", "One chip, one putt. Finish every ball."],
  ladder: ["Same club. Find the swing for this one.", "Step back. A little longer swing.", "Longer swing, same easy tempo."],
  pressure: ["Full routine. Every ball counts.", "One chance each. Pick your spot and go.", "Last hole. You need this one close."],
};
const LIE_TIPS: Record<ChipLie, string> = {
  fairway: "Pick a landing spot just on the green. Weight on your front foot and brush the grass.",
  rough: "Hit down a little steeper and hold on through the grass. Expect more roll.",
  bunker: "Open the face, dig your feet in and splash the sand two inches behind the ball. Full finish.",
};
const BUNKER_CONTACT = "Splash the same patch of sand every time.";

// ─── Pass marks ──────────────────────────────────────────────────────────────

const SKILL: Record<QuizSkill, number> = { new: 0.75, some: 1, strong: 1.25 };

function needFor(balls: number, rate: number, skill: QuizSkill, pressure: boolean): number {
  const share = Math.min(0.9, rate * SKILL[skill] * (pressure ? 1.2 : 1));
  return Math.max(1, Math.min(balls, Math.round(balls * share)));
}

// Share of chips a middle golfer gets inside the circle (feet) from this far.
function chipRate(yds: number, radius: number): number {
  const at6 = yds <= 15 ? 0.5 : yds <= 25 ? 0.35 : yds <= 40 ? 0.25 : 0.15;
  return radius === 3 ? at6 * 0.5 : radius === 10 ? Math.min(0.75, at6 * 1.6) : at6;
}

const lagRate = (ft: number) => (ft <= 20 ? 0.7 : ft <= 30 ? 0.6 : 0.5);

// ─── Blocks ──────────────────────────────────────────────────────────────────

// Mixed up on purpose: two blocks from the same zone never feel the same.
const CHIP_DISTS: Record<ShortZone, number[]> = { short: [10, 6, 15, 8, 12], mid: [20, 30, 25, 35, 18], long: [45, 55, 50, 60, 42] };
const CHIP_SPAN: Record<ShortZone, [number, number]> = { short: [5, 15], mid: [15, 40], long: [40, 60] };
const ZONE_ORDER: ShortZone[] = ["short", "mid", "long"];

const steps = ([lo, hi]: [number, number], n: number) =>
  Array.from({ length: n }, (_, i) => (n === 1 ? Math.round((lo + hi) / 2) : Math.round(lo + ((hi - lo) * i) / (n - 1))));

type Spot = Pick<PracticeBlock, "club" | "cue" | "detail" | "short"> & { rate: number; score: Omit<BlockScore, "need"> | null };

export function buildShortQuiz(
  kind: ShortQuizKind,
  answers: ShortQuizAnswers,
  opts: { handicap?: number; bag: Parameters<typeof quizClubs>[0] },
): ShortQuizSession {
  if (kind === "putt") return buildPuttSession(answers, opts.handicap);
  const { goal, inHand } = answers;
  const skill = quizSkill(opts.handicap);
  const pressure = goal === "pressure";
  const zones = ZONE_ORDER.filter((z) => answers.zones.includes(z));
  const sets = splitSets(shortQuizBalls(kind, answers), inHand);

  // About three sets a spot, more spots when the answers ask for variety.
  const variety = goal === "ladder" ? 4 : Math.max(zones.length, answers.lies.length);
  const count = Math.min(sets.length, MAX_WORK_BLOCKS, Math.max(variety, Math.round(sets.length / 3)));
  const spots = chipSpots(answers, zones, count, opts.bag);

  const perSpot = splitEven(sets.length, count);
  let at = 0;
  const blocks = spots.map((s, i): PracticeBlock => {
    const balls = sets.slice(at, at + perSpot[i]).reduce((n, b) => n + b, 0);
    at += perSpot[i];
    const { rate, score, ...rest } = s;
    return {
      id: `quiz-${kind}-${i + 1}`,
      section: "Chipping",
      ...rest,
      balls,
      unit: "balls",
      setSize: inHand,
      ...(score ? { score: { need: needFor(balls, rate, skill, pressure), ...score } } : {}),
    };
  });
  const balls = blocks.reduce((n, b) => n + b.balls, 0);
  return {
    blocks,
    label: goalInfo(kind, goal)?.session ?? "Session",
    balls,
    minutes: Math.max(5, Math.round((balls * secondsPerBall(kind, goal)) / 60 / 5) * 5),
  };
}

function chipSpots(a: ShortQuizAnswers, zones: ShortZone[], count: number, bag: Parameters<typeof quizClubs>[0]): Spot[] {
  const goal = a.goal as ChipGoal;
  const wedges = quizClubs(bag).filter((c) => c.group === "wedges");
  const club = (order: string[]) =>
    (order.map((id) => wedges.find((w) => w.canon === id)).find(Boolean) ?? wedges[0])?.name ?? "Any club";
  const clubFor = (dist: number, lie: ChipLie) =>
    club(lie === "bunker" ? ["sw", "lw", "gw"] : lie === "rough" || dist > 40 ? ["sw", "gw", "lw", "pw"] : dist <= 15 ? ["pw", "gw", "sw"] : ["gw", "sw", "pw"]);

  // Every zone from every lie, changing both from one spot to the next.
  // The first few spots already cover every lie and every zone picked.
  const n = a.lies.length * zones.length;
  const lap = a.lies.length !== zones.length ? n : zones.length;
  const pairs = Array.from({ length: n }, (_, i) => ({
    zone: zones[i % zones.length],
    lie: a.lies[(i + Math.floor(i / lap)) % a.lies.length],
  }));
  const span: [number, number] = [CHIP_SPAN[zones[0]][0], CHIP_SPAN[zones[zones.length - 1]][1]];
  const rungs = steps(span, count);
  const ladderClub = clubFor(span[1], a.lies.includes("rough") ? "rough" : a.lies[0]);
  const used: Record<ShortZone, number> = { short: 0, mid: 0, long: 0 };

  return Array.from({ length: count }, (_, i): Spot => {
    const pair = pairs[i % pairs.length];
    const ladder = goal === "ladder";
    const lie = ladder ? a.lies[i % a.lies.length] : pair.lie;
    const dist = ladder ? rungs[i] : CHIP_DISTS[pair.zone][used[pair.zone]++ % CHIP_DISTS[pair.zone].length];
    const cues = CHIP_CUES[goal];
    const cue = ladder ? cues[i === 0 ? 0 : i === count - 1 ? 2 : 1] : goal === "contact" && lie === "bunker" ? BUNKER_CONTACT : cues[i % cues.length];
    return {
      club: ladder ? ladderClub : clubFor(dist, lie),
      cue,
      detail: LIE_TIPS[lie],
      short: { kind: "chip", dist, lie },
      rate: goal === "updown" ? chipRate(dist, 6) * 0.7 : chipRate(dist, a.radius),
      score: goal === "contact" ? null : goal === "updown" ? { updown: true } : { radius: a.radius },
    };
  });
}

// ─── Putting: the same five parts every time ─────────────────────────────────

const WARM_PUTTS = 6;
const TEST_PUTTS = 6;
const LADDER_TOP = 6; // 1, 2, 3, 4, 5, 6 ft
const LAG_FT = [20, 30, 40];
const PASS_OF_6: Record<QuizSkill, number> = { new: 3, some: 4, strong: 5 };

/** Putts in each part: 30 = 6/6/6/6/6, 50 = 6/10/16/12/6, 70 = 6/16/24/18/6. */
export function puttSplit(total: number): { warm: number; gate: number; goal: number; ladder: number; test: number } {
  const runs = total < 45 ? 1 : total < 65 ? 2 : 3;
  const ladder = runs * LADDER_TOP;
  const rest = Math.max(12, total - WARM_PUTTS - TEST_PUTTS - ladder);
  const gate = Math.min(20, Math.max(6, Math.round(rest * 0.4)));
  return { warm: WARM_PUTTS, gate, goal: rest - gate, ladder, test: TEST_PUTTS };
}

// Even sets, never more than the balls in hand: 6 putts with 5 balls is two
// sets of 3, not a 5 and a 1.
const evenSet = (balls: number, inHand: number) => Math.ceil(balls / Math.ceil(balls / inHand));

function buildPuttSession(a: ShortQuizAnswers, handicap: number | undefined): ShortQuizSession {
  const goal = a.goal as PuttGoal;
  const skill = quizSkill(handicap);
  const total = shortQuizBalls("putt", a);
  const part = puttSplit(total);
  const pass6 = PASS_OF_6[skill];
  const lag = goal === "lag";
  const base = { section: "Putting", club: "Putter", unit: "balls" as const };

  const goalBlocks: PracticeBlock[] = lag
    ? splitEven(part.goal, LAG_FT.length).map((balls, i) => ({
        ...base,
        id: `quiz-putt-goal-${i + 1}`,
        balls,
        cue: "Putt from 20 ft, then 30, then 40. Stop each one within 3 ft of the hole.",
        detail: "Look at the hole on your practice strokes and let your eyes set the length. Longer putt, longer stroke, same tempo.",
        short: { kind: "putt", dist: LAG_FT[i], name: "Lag Putting Drill" },
        setSize: evenSet(balls, a.inHand),
        score: { need: needFor(balls, lagRate(LAG_FT[i]), skill, false), radius: LAG_CIRCLE_FT },
      }))
    : goal === "make"
    ? [{
        ...base,
        id: "quiz-putt-goal",
        balls: part.goal,
        cue: "Drop balls in a circle 3 ft from the hole. Work your way around and make them all.",
        detail: "Every spot breaks a little differently. Read each one, pick a spot just in front of the ball and roll it over that spot.",
        short: { kind: "putt", dist: 3, name: "3 Foot Circle Drill" },
        setSize: evenSet(part.goal, a.inHand),
        score: { need: needFor(part.goal, 0.8, skill, false) },
      }]
    // In a row takes as many putts as it takes. Long sessions do it again.
    : Array.from({ length: Math.min(4, Math.max(1, Math.round(part.goal / 24))) }, (_, i): PracticeBlock => {
        const n = total < 45 ? 5 : 10;
        return {
          ...base,
          id: `quiz-putt-goal-${i + 1}`,
          balls: n,
          cue: `Make ${n} in a row from 3 ft. Miss one and you start over.`,
          detail: "Same routine every ball. Move around the hole so no two putts are the same. If it's taking too long, tap Next and move on.",
          short: { kind: "putt", dist: 3, name: `Make ${n} in a Row Drill` },
          score: { need: n, streak: true },
        };
      });

  const runs = part.ladder / LADDER_TOP;
  const blocks: PracticeBlock[] = [
    {
      ...base,
      id: "quiz-putt-warm",
      balls: part.warm,
      cue: "Find a flat 10 ft putt. Hit 3 one way, then 3 back. Just feel the speed.",
      detail: "Don't worry about making them. Watch how far each one rolls out and match the next one to it.",
      short: { kind: "putt", dist: 10, name: "Speed Calibration Warm Up" },
      setSize: Math.min(3, a.inHand),
    },
    {
      ...base,
      id: "quiz-putt-gate",
      balls: part.gate,
      cue: "Push two tees in the ground a foot in front of the ball, just wider than the ball. Roll it through.",
      detail: "Pick a straight putt, 3 to 5 ft. If you keep hitting the same tee, your face is pointing that way at impact.",
      short: { kind: "putt", dist: 4, name: "Gate Drill", gate: true },
      setSize: evenSet(part.gate, a.inHand),
      score: { need: needFor(part.gate, 0.7, skill, false) },
    },
    ...goalBlocks,
    {
      ...base,
      id: "quiz-putt-ladder",
      balls: part.ladder,
      cue: `One putt from each foot, 1 to 6.${runs > 1 ? ` Do it ${runs} times, your best run counts.` : " Count your makes."}`,
      detail: "Put a tee or a ball down at each foot before you start. Make or miss, step back to the next one.",
      short: { kind: "putt", dist: 1, name: `1 to ${LADDER_TOP} Foot Ladder`, ladder: LADDER_TOP },
      score: { need: pass6 },
    },
    {
      ...base,
      id: "quiz-putt-test",
      balls: part.test,
      cue: lag
        ? "6 putts from 30 ft, one ball at a time. Stop each one within 3 ft."
        : "6 putts from 4 ft, one ball at a time. Go through your full routine on each.",
      detail: "Treat every one like it's for par on the last hole. Step away, read it again, then go.",
      short: { kind: "putt", dist: lag ? 30 : 4, name: "Pressure Test" },
      score: { need: pass6, ...(lag ? { radius: LAG_CIRCLE_FT } : {}) },
    },
  ];
  return {
    blocks,
    label: goalInfo("putt", goal)?.session ?? "Putting session",
    balls: blocks.reduce((n, b) => n + b.balls, 0),
    minutes: a.minutes ?? Math.round((total * secondsPerBall("putt")) / 60 / 5) * 5,
  };
}

export interface PuttPart { label: string; name: string; how: string; line: string; balls: number; streak: boolean }

/** The five parts of a putting session, for the quiz result. Goal blocks are one row. */
export function puttParts(blocks: PracticeBlock[]): PuttPart[] {
  const goal = blocks.filter((b) => b.id.startsWith("quiz-putt-goal"));
  const parts: [string, PracticeBlock[]][] = [
    ["Warm up", blocks.filter((b) => b.id === "quiz-putt-warm")],
    ["Start line", blocks.filter((b) => b.id === "quiz-putt-gate")],
    ["Your goal", goal],
    ["Ladder", blocks.filter((b) => b.id === "quiz-putt-ladder")],
    ["Finish", blocks.filter((b) => b.id === "quiz-putt-test")],
  ];
  return parts.filter(([, list]) => list.length > 0).map(([label, list]) => {
    const b = list[0];
    const streak = !!b.score?.streak;
    const dist = label === "Your goal" && b.score?.radius ? `${LAG_FT.slice(0, -1).join(", ")} and ${LAG_FT[LAG_FT.length - 1]} ft` : distLabel(b.short!);
    const rule = !b.score ? "no score"
      : streak ? (list.length > 1 ? `${list.length} rounds` : "a miss starts it over")
      : list.length > 1 ? ruleTag(b.score, b.short)
      : `${ruleTag(b.score, b.short)}, pass ${b.score.need} of ${passBalls(b)}`;
    return { label, name: b.short!.name ?? "", how: b.cue, line: `${dist} · ${rule}`, balls: list.reduce((n, x) => n + x.balls, 0), streak };
  });
}

/** Which sets belong to which block: "Sets 1 to 3", "Set 4", "Finish". */
export function setLabels(blocks: PracticeBlock[]): string[] {
  let at = 0;
  return blocks.map((b) => {
    const n = setsOf(b).length;
    if (!n) return "Finish";
    const from = at + 1;
    at += n;
    return n === 1 ? `Set ${from}` : `Sets ${from} to ${at}`;
  });
}

/** The same blocks scored ball by ball instead of once per set. */
export function tapEachBall(blocks: PracticeBlock[]): PracticeBlock[] {
  return blocks.map(({ setSize: _drop, ...b }) => b);
}

/** Usage event details for a run, like the range quiz: the goal and the size. */
export function shortQuizRun(kind: ShortQuizKind, a: ShortQuizAnswers): { goal: string; bucket: string } {
  return { goal: `${kind}-quiz-${a.goal}`, bucket: a.balls ? `${a.balls}-balls` : String(a.minutes) };
}

// ─── Last answers, on this phone ─────────────────────────────────────────────

export interface ShortQuizPrefs extends Partial<ShortQuizAnswers> { tapEach?: boolean }
const prefsKey = (kind: ShortQuizKind) => `range-rat:short-quiz:${kind}`;

export function saveShortQuiz(kind: ShortQuizKind, a: ShortQuizPrefs): void {
  try { localStorage.setItem(prefsKey(kind), JSON.stringify(a)); } catch {}
}

export function loadShortQuiz(kind: ShortQuizKind): ShortQuizPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(prefsKey(kind)) ?? "{}") as Record<string, unknown>;
    const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
    const { minutes, balls: count } = SHORT_SIZES[kind];
    const balls = num(p.balls, count.min, count.max);
    const lies = Array.isArray(p.lies) ? p.lies : [];
    const zones = Array.isArray(p.zones) ? p.zones : [];
    return {
      inHand: num(p.inHand, 1, MAX_SET_SIZE),
      balls,
      minutes: balls ? undefined : num(p.minutes, minutes.min, minutes.max),
      zones: ZONE_ORDER.filter((z) => zones.includes(z)),
      lies: (["fairway", "rough", "bunker"] as const).filter((l) => lies.includes(l)),
      goal: SHORT_GOALS[kind].find((g) => g.value === p.goal)?.value,
      radius: CHIP_CIRCLES_FT.find((r) => r === p.radius),
      tapEach: p.tapEach === true,
    };
  } catch { return {}; }
}
