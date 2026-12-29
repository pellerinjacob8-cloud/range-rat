import type { BlockScore, ChipLie, PuttBreak } from "./drills";
import type { PracticeBlock } from "./practicePlan";
import { quizClubs, quizSkill, splitEven, type QuizSkill } from "./quizPlan";
import { CHIP_CIRCLES_FT, LAG_CIRCLE_FT, MAX_SET_SIZE, setsOf, splitSets } from "./shortGame";

// The Putting and Chipping quizzes: balls in hand, time or total balls, where
// from, and one goal in, a list of blocks out. They are the same putting and
// chipping blocks the session builder makes, scored once per set.

export type ShortQuizKind = "putt" | "chip";
export type ShortZone = "short" | "mid" | "long";
export type ChipGoal = "landing" | "contact" | "updown" | "ladder" | "pressure";
export type PuttGoal = "make" | "lag" | "break" | "pressure";
export type PuttMiss = "short" | "long" | "left" | "right" | "unsure";

export interface ShortQuizAnswers {
  inHand: number;   // balls the golfer hits before picking them up: the set size
  minutes?: number; // one of the two, never both
  balls?: number;
  zones: ShortZone[];
  lies: ChipLie[];  // chipping only
  goal: ChipGoal | PuttGoal;
  miss?: PuttMiss;  // putting only
  radius: number;   // chipping circle in feet
}

export interface ShortQuizSession {
  blocks: PracticeBlock[];
  label: string;
  balls: number;
  minutes: number;
}

export const IN_HAND = [3, 5, 10];
export const SHORT_MINUTES = { picks: [15, 30, 45, 60], min: 10, max: 120 };
export const SHORT_BALLS = { picks: [30, 50, 75, 100], min: 10, max: 200 };
export const DEFAULT_CIRCLE = 6;
const STREAK_BALLS = 10;
const STREAK_FT = 3;
const MAX_WORK_BLOCKS = 10;

export const ZONES: Record<ShortQuizKind, { value: ShortZone; label: string; sub: string }[]> = {
  putt: [
    { value: "short", label: "Short", sub: "3 to 6 ft" },
    { value: "mid", label: "Mid", sub: "6 to 15 ft" },
    { value: "long", label: "Lag", sub: "15 to 40 ft" },
  ],
  chip: [
    { value: "short", label: "Short chips", sub: "5 to 15 yds" },
    { value: "mid", label: "Pitches", sub: "15 to 40 yds" },
    { value: "long", label: "Long pitches", sub: "40 to 60 yds" },
  ],
};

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
    { value: "make", label: "Make it", sub: "Hole them. From 20 ft out, inside 3 ft counts", session: "Make it session" },
    { value: "lag", label: "Lag ladder", sub: "15 to 40 ft, stop it inside 3 ft", session: "Lag ladder session" },
    { value: "break", label: "Break", sub: "Left to right and right to left", session: "Breaking putts session" },
    { value: "pressure", label: "Pressure", sub: "Ends with 10 in a row from 3 ft", session: "Putting pressure session" },
  ],
};

export const MISSES: { value: PuttMiss; label: string }[] = [
  { value: "short", label: "Short" },
  { value: "long", label: "Long" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "unsure", label: "Not sure" },
];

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
  const fit = ((a.minutes ?? SHORT_MINUTES.min) * 60) / secondsPerBall(kind, a.goal);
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

const PUTT_CUES: Record<PuttGoal, string[]> = {
  make: ["Pick your line. Roll it in.", "Same routine, every putt.", "Read it, pick a spot, roll it over the spot."],
  lag: ["Speed first. Finish it inside 3 ft.", "Longer stroke, same tempo.", "Look at the hole, feel the distance."],
  break: ["Pick the high point. Start it there.", "Let the slope do the work.", "Play more break than you think."],
  pressure: ["Full routine. Every putt counts.", "This one is for par.", "One look, one stroke."],
};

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

const puttRate = (ft: number) => (ft <= 3 ? 0.8 : ft <= 4 ? 0.7 : ft <= 5 ? 0.6 : ft <= 6 ? 0.5 : ft <= 8 ? 0.4 : ft <= 10 ? 0.3 : 0.2);
const lagRate = (ft: number) => (ft <= 20 ? 0.7 : ft <= 30 ? 0.6 : 0.5);

// ─── Blocks ──────────────────────────────────────────────────────────────────

// Mixed up on purpose: two blocks from the same zone never feel the same.
const CHIP_DISTS: Record<ShortZone, number[]> = { short: [10, 6, 15, 8, 12], mid: [20, 30, 25, 35, 18], long: [45, 55, 50, 60, 42] };
const PUTT_DISTS: Record<ShortZone, number[]> = { short: [4, 6, 3, 5], mid: [8, 12, 10, 15], long: [20, 30, 25, 40, 35] };
const CHIP_SPAN: Record<ShortZone, [number, number]> = { short: [5, 15], mid: [15, 40], long: [40, 60] };
const LADDER_FT: [number, number] = [15, 40];
const ZONE_ORDER: ShortZone[] = ["short", "mid", "long"];

const steps = ([lo, hi]: [number, number], n: number) =>
  Array.from({ length: n }, (_, i) => (n === 1 ? Math.round((lo + hi) / 2) : Math.round(lo + ((hi - lo) * i) / (n - 1))));

type Spot = Pick<PracticeBlock, "club" | "cue" | "detail" | "short"> & { rate: number; score: Omit<BlockScore, "need"> | null };

export function buildShortQuiz(
  kind: ShortQuizKind,
  answers: ShortQuizAnswers,
  opts: { handicap?: number; bag: Parameters<typeof quizClubs>[0] },
): ShortQuizSession {
  const { goal, inHand } = answers;
  const skill = quizSkill(opts.handicap);
  const pressure = goal === "pressure";
  const zones = ZONE_ORDER.filter((z) => answers.zones.includes(z));
  const total = shortQuizBalls(kind, answers);

  // The 10 in a row at the end comes out of the total. By the minute, what's
  // left goes back to whole sets.
  const streak = kind === "putt" && pressure;
  const left = Math.max(0, total - (streak ? STREAK_BALLS : 0));
  const work = answers.balls || !streak ? left : Math.round(left / inHand) * inHand;
  const sets = splitSets(work, inHand);

  // About three sets a spot, more spots when the answers ask for variety.
  const variety = goal === "ladder" || goal === "lag" ? 4
    : kind === "chip" ? Math.max(zones.length, answers.lies.length)
    : Math.max(zones.length, goal === "break" ? 2 : 1) + (answers.miss && answers.miss !== "unsure" ? 1 : 0);
  const count = Math.min(sets.length, MAX_WORK_BLOCKS, Math.max(variety, Math.round(sets.length / 3)));
  const spots = kind === "chip" ? chipSpots(answers, zones, count, opts.bag) : puttSpots(answers, zones, count);

  const perSpot = splitEven(sets.length, count);
  let at = 0;
  const blocks = spots.map((s, i): PracticeBlock => {
    const balls = sets.slice(at, at + perSpot[i]).reduce((n, b) => n + b, 0);
    at += perSpot[i];
    const { rate, score, ...rest } = s;
    return {
      id: `quiz-${kind}-${i + 1}`,
      section: kind === "putt" ? "Putting" : "Chipping",
      ...rest,
      balls,
      unit: "balls",
      setSize: inHand,
      ...(score ? { score: { need: needFor(balls, rate, skill, pressure), ...score } } : {}),
    };
  });
  if (streak) {
    blocks.push({
      id: "quiz-putt-streak", section: "Putting", club: "Putter", balls: STREAK_BALLS, unit: "balls",
      cue: "Go around the hole. Every putt breaks differently.",
      detail: "Same routine every ball. A miss starts the count over.",
      short: { kind: "putt", dist: STREAK_FT },
      score: { need: STREAK_BALLS, streak: true },
    });
  }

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

function puttSpots(a: ShortQuizAnswers, zones: ShortZone[], count: number): Spot[] {
  const goal = a.goal as PuttGoal;
  const pace = a.miss === "short" || a.miss === "long";
  const line = a.miss === "left" || a.miss === "right";
  const putt = (dist: number, brk: PuttBreak, cue: string, detail?: string, lag = dist >= 20): Spot => ({
    club: "Putter",
    cue,
    ...(detail ? { detail } : {}),
    short: { kind: "putt", dist, brk },
    rate: lag ? lagRate(dist) : puttRate(dist),
    score: lag ? { radius: LAG_CIRCLE_FT } : {},
  });
  const paceCue = a.miss === "short" ? "Get every putt past the front edge." : "Let it die at the hole.";
  const paceTip = a.miss === "short"
    ? "You said you miss short. A putt that stops short can't go in, so roll it up to 3 ft past."
    : "You said you miss long. Look at the hole on your practice strokes and shorten the backswing.";

  // The miss opens the session. The lag ladder is all pace, so a short or long
  // miss only changes its words. One spot always stays with the goal.
  const fix: Spot[] = (
    line ? [
      putt(5, "straight", "Roll it through a gate.", `You said you miss ${a.miss}. Put two tees a foot in front of the ball, just wider than a ball, and roll it through.`),
      putt(8, "lr", "Pick a start line and trust it.", "Aim at the high point of the break, not the hole. Start it there."),
      putt(8, "rl", "Pick a start line and trust it.", "Aim at the high point of the break, not the hole. Start it there."),
    ]
    : pace && goal !== "lag" ? [putt(20, "straight", paceCue, paceTip), putt(30, "straight", paceCue, paceTip)]
    : []
  ).slice(0, Math.max(0, Math.min(count - 1, Math.max(1, Math.min(count - zones.length, Math.floor(count / 2))))));

  const left = count - fix.length;
  const rungs = steps(LADDER_FT, left);
  const breaks: PuttBreak[] = goal === "break" ? ["lr", "rl"] : ["straight", "lr", "rl"];
  const used: Record<ShortZone, number> = { short: 0, mid: 0, long: 0 };
  const cues = PUTT_CUES[goal];
  return [...fix, ...Array.from({ length: left }, (_, i): Spot => {
    if (goal === "lag") return putt(rungs[i], "straight", pace ? paceCue : cues[i % cues.length], pace ? paceTip : undefined, true);
    const zone = zones[i % zones.length];
    return putt(PUTT_DISTS[zone][used[zone]++ % PUTT_DISTS[zone].length], breaks[i % breaks.length], cues[i % cues.length]);
  })];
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
    const balls = num(p.balls, SHORT_BALLS.min, SHORT_BALLS.max);
    const lies = Array.isArray(p.lies) ? p.lies : [];
    const zones = Array.isArray(p.zones) ? p.zones : [];
    return {
      inHand: num(p.inHand, 1, MAX_SET_SIZE),
      balls,
      minutes: balls ? undefined : num(p.minutes, SHORT_MINUTES.min, SHORT_MINUTES.max),
      zones: ZONE_ORDER.filter((z) => zones.includes(z)),
      lies: (["fairway", "rough", "bunker"] as const).filter((l) => lies.includes(l)),
      goal: SHORT_GOALS[kind].find((g) => g.value === p.goal)?.value,
      miss: MISSES.find((m) => m.value === p.miss)?.value,
      radius: CHIP_CIRCLES_FT.find((r) => r === p.radius),
      tapEach: p.tapEach === true,
    };
  } catch { return {}; }
}
