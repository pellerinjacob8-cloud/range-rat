import { FINAL_TEST_ID, CANONICAL_CLUBS, type BlockScore } from "./drills";
import { standardCarry } from "./shots";
import {
  buildPlan, estimateMinutes, finalTestBlock, totalBalls, wedgeLabel, wedgeYards,
  type PlanLevel, type PracticeAreaKey, type PracticeBlock, type SwingYards, type WedgeOption,
} from "./practicePlan";

// The Driving Range quiz: time or ball count, clubs and focus in, a list of blocks out. Each
// focus uses a different kind of block the runner already has:
//   mix       today's Standard session (final test at the end)
//   feel      slow swings, nothing scored
//   distance  a target yardage on every block
//   accuracy  scored blocks: a circle around the pin, a fairway for the long clubs
//   pressure  the same targets with a higher pass mark, then the final test
//   warmup    short and easy before a round
// Handicap sets the size of the targets and the pass marks. The final test
// stays the same for everyone.

export type QuizClubGroup = "wedges" | "short-irons" | "mid-irons" | "long-irons" | "woods" | "driver";
export type QuizFocus = "mix" | "feel" | "distance" | "accuracy" | "pressure" | "warmup";
export type QuizSkill = "new" | "some" | "strong";

export interface QuizAnswers {
  minutes?: number; // one of the two: the time, or an exact number of balls
  balls?: number;
  clubs: QuizClubGroup[];
  focus: QuizFocus;
}

export const QUIZ_TIMES = [15, 30, 45, 60];
export const MIN_QUIZ_MINUTES = 15;
export const MAX_QUIZ_MINUTES = 150;
export const QUIZ_BALLS = [30, 50, 75, 100];

export const QUIZ_CLUBS: { value: QuizClubGroup; label: string }[] = [
  { value: "wedges", label: "Wedges" },
  { value: "short-irons", label: "Short irons" },
  { value: "mid-irons", label: "Mid irons" },
  { value: "long-irons", label: "Long irons" },
  { value: "woods", label: "Woods and hybrids" },
  { value: "driver", label: "Driver" },
];

export const QUIZ_FOCUS: { value: QuizFocus; label: string; sub: string; session: string }[] = [
  { value: "mix", label: "Mix it up", sub: "A bit of everything", session: "Mixed session" },
  { value: "feel", label: "Feel and contact", sub: "Slow swings, clean strikes", session: "Feel and contact session" },
  { value: "distance", label: "Distance control", sub: "A number on every block", session: "Distance control session" },
  { value: "accuracy", label: "Accuracy", sub: "Hit the circle or the fairway", session: "Accuracy session" },
  { value: "pressure", label: "Pressure", sub: "Pass marks and a final test", session: "Pressure session" },
  { value: "warmup", label: "Warm up for a round", sub: "Short and easy", session: "Round warm up" },
];

export const focusInfo = (f: QuizFocus) => QUIZ_FOCUS.find((x) => x.value === f)!;

// About 50 seconds a ball, to the nearest 5 balls.
export function ballsForMinutes(minutes: number): number {
  return Math.round((minutes * 60) / 50 / 5) * 5;
}

// To the nearest 5 minutes, for the line under the ball count.
export function minutesForBalls(balls: number): number {
  return Math.round((balls * 50) / 60 / 5) * 5;
}

/** The size the golfer asked for, in balls. */
export function quizBalls(a: Pick<QuizAnswers, "minutes" | "balls">): number {
  return a.balls ?? ballsForMinutes(a.minutes ?? MIN_QUIZ_MINUTES);
}

// No handicap ("I don't know") plays as the middle level.
export function quizSkill(handicap: number | undefined): QuizSkill {
  if (handicap === undefined || Number.isNaN(handicap)) return "some";
  return handicap >= 20 ? "new" : handicap >= 10 ? "some" : "strong";
}

const SIZES: Record<QuizSkill, { wedge: number; iron: number; fairway: number }> = {
  new:    { wedge: 15, iron: 15, fairway: 50 },
  some:   { wedge: 10, iron: 15, fairway: 40 },
  strong: { wedge: 5,  iron: 10, fairway: 30 },
};
const PASS: Record<"accuracy" | "pressure", Record<QuizSkill, number>> = {
  accuracy: { new: 0.4, some: 0.5, strong: 0.6 },
  pressure: { new: 0.5, some: 0.6, strong: 0.7 },
};

// ─── Clubs ───────────────────────────────────────────────────────────────────

interface BagClub { id: string; name: string; type?: string; ironNumber?: number }
interface QuizClub extends BagClub { group: QuizClubGroup; canon?: string; carry: number }

// Used until the golfer saves a bag, same as the rest of Practice.
const DEFAULT_BAG = ["sw", "gw", "pw", "9i", "8i", "7i", "6i", "5i", "4h", "3h", "3w", "driver"];

function groupOf(club: BagClub, canon: string | undefined): QuizClubGroup | null {
  const name = club.name.toLowerCase();
  if (club.type === "putter" || /putter/.test(name)) return null;
  if (canon === "driver" || club.type === "driver" || /driver/.test(name)) return "driver";
  const type = CANONICAL_CLUBS.find((c) => c.id === canon)?.type ?? club.type;
  if (type === "wedge" || /wedge|\b(4[4-9]|5\d|6[0-4])\s*(°|deg)/.test(name)) return "wedges";
  if (type === "wood" || type === "hybrid" || /wood|hybrid|\b\d\s*-?\s*[hw]\b/.test(name)) return "woods";
  const n = canon ? parseInt(canon, 10) : club.ironNumber ?? parseInt(name.match(/\b(\d{1,2})\s*-?\s*(i|iron)\b/)?.[1] ?? "", 10);
  if (!Number.isFinite(n)) return type === "iron" ? "mid-irons" : null;
  if (n >= 10) return "wedges"; // a 10 iron is the pitching wedge
  return n >= 8 ? "short-irons" : n >= 5 ? "mid-irons" : "long-irons";
}

/** The golfer's clubs by quiz group, shortest first. */
export function quizClubs(bag: BagClub[]): QuizClub[] {
  const read = (list: BagClub[]) => {
    const seen = new Set<string>();
    return list.flatMap((c): QuizClub[] => {
      const canon = (CANONICAL_CLUBS.find((x) => x.id === c.id) ?? CANONICAL_CLUBS.find((x) => x.name === c.name))?.id;
      const group = groupOf(c, canon);
      if (!group || seen.has(c.name)) return [];
      seen.add(c.name);
      return [{ ...c, group, canon, carry: standardCarry(c) }];
    }).sort((a, b) => a.carry - b.carry);
  };
  const own = read(bag);
  return own.length ? own : read(CANONICAL_CLUBS.filter((c) => DEFAULT_BAG.includes(c.id)).map((c) => ({ id: c.id, name: c.name, type: c.type })));
}

export function groupsInBag(bag: BagClub[]): QuizClubGroup[] {
  const have = new Set(quizClubs(bag).map((c) => c.group));
  return QUIZ_CLUBS.map((g) => g.value).filter((g) => have.has(g));
}

// ─── Words ───────────────────────────────────────────────────────────────────

type Swing = "half" | "three" | "full";
type Kind = "wedge" | "iron" | "long"; // long: woods, hybrids and driver
interface Words { cue: string; detail: string }

const FEEL: Record<"short" | "long", Words[]> = {
  short: [
    { cue: "Half speed, brush the ground", detail: "Same club, half the effort. Listen for a clean strike and don't watch where it goes." },
    { cue: "Slow swing, hold your finish", detail: "Finish with your belt buckle at the target and stay there until the ball lands." },
    { cue: "Feet together, easy tempo", detail: "Feet a few inches apart. If you lose your balance, swing slower." },
  ],
  long: [
    { cue: "Tee it up, slow and smooth", detail: "About 70% speed. Centered contact goes farther than a hard swing that misses the middle." },
    { cue: "Slow takeaway, hold your finish", detail: "Take the club back low and slow, then finish in balance and hold it." },
  ],
};

const DISTANCE: Record<Swing, Words> = {
  half: { cue: "Short swing, same length every ball", detail: "Hands go back to about hip height. Find the swing length that carries the number, then repeat it." },
  three: { cue: "Three-quarter swing, same tempo", detail: "Hands go back to about shoulder height. Change the length of the swing, not how hard you swing." },
  full: { cue: "Smooth full swing to the number", detail: "Pick a flag close to the number. Watch where the misses land: short, long, or on line." },
};
const DISTANCE_SOFT: Words = { cue: "Same club, take 10 yards off", detail: "Grip down an inch and make a shorter, smooth swing. Taking yards off is a shot you'll need on the course." };

const AIM: Record<Kind, Words> = {
  wedge: { cue: "Pick one flag, land every ball at it", detail: "Pick a landing spot near the flag. Mark a hit when the ball finishes inside the circle." },
  iron: { cue: "Pick one flag, aim every ball at it", detail: "Stand behind the ball and pick your flag. Aim the clubface first, then your feet." },
  long: { cue: "Keep it between two targets", detail: "Pick two flags as the edges of your fairway. Anything between them is a hit." },
};
const PRESSURE: Record<Kind, Words> = {
  wedge: { cue: "Full routine. Every ball counts.", detail: "One chance per ball, like a wedge from the fairway. Step away and start over if you don't feel ready." },
  iron: { cue: "Full routine. Every ball counts.", detail: "Play each ball like an approach shot. Pick the target, picture it, then go." },
  long: { cue: "First tee. Find the fairway.", detail: "Every ball is the first tee shot of the day. Pick your line, one practice swing, then go." },
};
const MIX: Record<Kind, Words> = {
  wedge: { cue: "Land it near the closest flag", detail: "Try a few swing sizes until one lands close, then repeat it." },
  iron: { cue: "Pick a target, commit to it", detail: "Pick a specific spot before every ball, not just a direction." },
  long: { cue: "Pick a fairway, full routine", detail: "Stand behind the ball, pick a line, one practice swing, then go." },
};
// The second time around with the same kind of club, so rows don't repeat.
const AIM_AGAIN: Record<Kind, Words> = {
  wedge: { cue: "New flag, same club", detail: "Change the picture, not the swing. Mark a hit when the ball finishes inside the circle." },
  iron: { cue: "New flag, step back between balls", detail: "Walk behind the ball every time and start your aim from zero." },
  long: { cue: "New fairway, pick a new line", detail: "Choose two different flags as the edges. Anything between them is a hit." },
};
const PRESSURE_AGAIN: Record<Kind, Words> = {
  wedge: { cue: "Wedge in hand. Get it close.", detail: "Give every ball a story. This one has to finish close." },
  iron: { cue: "One shot to hit the green", detail: "Step off after each ball. Back in only when you're ready to commit." },
  long: { cue: "Last hole. You need this fairway.", detail: "Slow your breathing, pick a small target, then make your normal swing." },
};
const MIX_AGAIN: Record<Kind, Words> = {
  wedge: { cue: "New flag every ball", detail: "On the course you never hit the same wedge twice. Switch targets each ball." },
  iron: { cue: "New target every ball", detail: "Play each ball like an approach shot. Pick the target, picture it, then go." },
  long: { cue: "Smooth swing, hold your finish", detail: "Same routine, a little less speed. Balance first." },
};
const EASY: Words = { cue: "Easy swings, pick a target", detail: "You're getting loose, not fixing your swing. Smooth tempo and a full finish." };
const FIRST_TEE: Words = { cue: "Picture the first tee shot", detail: "Go through your full routine on every ball. Leave the range on a good one." };
const WARM: Words[] = [
  { cue: "Half swings, just make contact", detail: "Hands go back to about hip height. Don't worry where it goes." },
  { cue: "Build up to a smooth full swing", detail: "A little longer each ball. Keep it smooth enough to hold your finish." },
];

// ─── Blocks ──────────────────────────────────────────────────────────────────

const MAX_BALLS = 12;     // no block goes over this
const WARMUP_MAX = 40;    // Warm up for a round stays short whatever the time
const kindOf = (g: QuizClubGroup): Kind => (g === "wedges" ? "wedge" : g === "driver" || g === "woods" ? "long" : "iron");
const SECTION: Record<QuizClubGroup, string> = {
  wedges: "Wedges", "short-irons": "Irons", "mid-irons": "Irons", "long-irons": "Irons", woods: "Woods", driver: "Tee shots",
};
const AREA: Record<Kind, PracticeAreaKey> = { wedge: "wedges", iron: "irons", long: "tee-shots" };

export function splitEven(total: number, parts: number): number[] {
  return Array.from({ length: parts }, (_, i) => Math.floor(total / parts) + (i < total % parts ? 1 : 0));
}

export interface QuizSession {
  blocks: PracticeBlock[];
  label: string;
  balls: number;
  minutes: number;
  estimated: boolean; // a target came from a typical carry, not a saved one
}

export function buildQuizSession(
  answers: QuizAnswers,
  opts: { handicap?: number; cueLevel: PlanLevel; bag: BagClub[]; yardages?: Record<string, SwingYards> },
): QuizSession {
  const { focus } = answers;
  const yardages = opts.yardages ?? {};
  const all = quizClubs(opts.bag);
  const picked = all.filter((c) => answers.clubs.includes(c.group));
  const clubs = picked.length ? picked : all;
  const wedges = clubs.filter((c) => c.group === "wedges");
  const skill = quizSkill(opts.handicap);
  let estimated = false;

  const asked = quizBalls(answers);
  const target = focus === "warmup" ? Math.min(WARMUP_MAX, asked) : asked;

  // A wedge block says "Wedge" and lets the golfer pick. `prefer`: the club it opens on.
  const wedgeClub = (swing: Swing): QuizClub => {
    const order = swing === "half" ? ["sw", "gw", "lw", "pw"] : swing === "three" ? ["gw", "sw", "pw"] : ["pw", "gw", "sw"];
    return order.map((id) => wedges.find((w) => w.canon === id)).find(Boolean) ?? wedges[wedges.length - 1];
  };
  const withWedges = (b: PracticeBlock, first: QuizClub, group: string, words: (w: QuizClub) => Words & { yards?: number }): PracticeBlock => {
    const option = (w: QuizClub): WedgeOption => ({ club: w.name, label: wedgeLabel(w.canon ?? "") ?? w.name, ...words(w) });
    const own = option(first);
    const { yards: _drop, ...rest } = b;
    return {
      ...rest,
      club: first.name,
      cue: own.cue,
      detail: own.detail,
      ...(own.yards ? { yards: own.yards } : {}),
      ...(wedges.length > 1
        ? { wedges: [own, ...[...wedges].reverse().filter((w) => w.name !== first.name).map(option)], ...(group ? { wedgeGroup: group } : {}) }
        : {}),
    };
  };
  const wedgeCarry = (w: QuizClub, swing: Swing): number => {
    const saved = yardages[w.id];
    if (!(swing === "half" ? saved?.halfSwing : swing === "three" ? saved?.threeQuarterSwing : saved?.fullSwing)) estimated = true;
    return wedgeYards(w, yardages)[swing];
  };
  const carryOf = (c: QuizClub): number => {
    const saved = yardages[c.id]?.fullSwing;
    if (saved && saved > 0) return Math.round(saved);
    estimated = true;
    return c.carry;
  };

  const done = (blocks: PracticeBlock[]): QuizSession => ({
    blocks, label: focusInfo(focus).session, balls: totalBalls(blocks), minutes: estimateMinutes(blocks), estimated,
  });

  // The final test: the usual one with the clubs picked. Skipped with nothing
  // but a driver, where a 15 yard circle makes no sense.
  let test = focus === "mix" || focus === "pressure" ? finalTestBlock(opts.cueLevel, clubs, yardages) : null;
  if (test && wedges.some((w) => w.name === test!.club)) {
    const { cue, detail } = test;
    test = withWedges(test, wedges.find((w) => w.name === test!.club)!, "", (w) => ({
      cue, detail: detail ?? "", ...(yardages[w.id]?.fullSwing ? { yards: Math.round(yardages[w.id].fullSwing!) } : {}),
    }));
  }

  // Mix it up with the whole bag is today's Standard session.
  if (focus === "mix" && groupsInBag(opts.bag).every((g) => answers.clubs.includes(g)) && target >= 30) {
    const plan = buildPlan({ length: "quick", addOns: target >= 50 ? ["tee-shots"] : [], level: opts.cueLevel, targetBalls: target }, clubs, yardages);
    if (plan[0]?.section === "Warm-up" && plan.length >= 5 && plan[plan.length - 1].id === FINAL_TEST_ID) {
      return done(plan.map((b) => {
        if (b.id === FINAL_TEST_ID && test) return test;
        // The short wedge block gets the same Wedge pick as the others.
        const own = b.id === "dist-1" ? wedges.find((w) => w.name === b.club) : undefined;
        if (!own || b.wedges) return b;
        const { cue, detail } = b;
        const from = wedgeYards(own, yardages).half;
        const swap = (text: string, w: QuizClub) => text.replace(`${from} yards`, `${wedgeYards(w, yardages).half} yards`);
        return withWedges(b, own, b.id, (w) => ({ cue: swap(cue, w), detail: swap(detail ?? "", w) }));
      }));
    }
  }

  // ── Warm-up: the shortest club picked, easy swings
  const warmBalls = target < 30 ? 5 : target < 50 ? 6 : 8;
  const warm = splitEven(warmBalls, target < 50 ? 1 : 2).map((balls, i, list): PracticeBlock => {
    const words = list.length === 1 ? { cue: "Half swings, then build up", detail: WARM[0].detail } : WARM[i];
    const c = wedges.length ? wedgeClub("full") : clubs[0];
    const b: PracticeBlock = { id: `quiz-warm-${i + 1}`, section: "Warm-up", area: AREA[kindOf(c.group)], club: c.name, balls, unit: "balls", ...words };
    return wedges.length ? withWedges(b, c, "quiz-warm", () => words) : b;
  });

  // ── Focus: which clubs, in how many blocks. One lane per group picked;
  // wedges count as one club with three swing lengths.
  const swings: Swing[] = (focus === "distance" ? ["half", "three", "full"] as Swing[] : ["full", "half", "three"] as Swing[])
    // Next to other clubs, wedges don't take over the session.
    .slice(0, focus === "distance" || clubs.every((c) => c.group === "wedges") ? 3 : 2);
  type Pick = { club: QuizClub; swing: Swing; order: number };
  const lanes: Pick[][] = QUIZ_CLUBS.map(({ value }) => {
    if (value === "wedges") return wedges.length ? swings.map((swing) => ({ club: wedgeClub(swing), swing, order: { half: 0, three: 1, full: 2 }[swing] })) : [];
    return clubs.filter((c) => c.group === value).map((club) => ({ club, swing: "full" as const, order: 10 + club.carry }));
  }).filter((l) => l.length > 0);

  const room = target - warmBalls - (test?.balls ?? 0);
  const size = focus === "warmup" || target < 30 ? 5 : target < 60 ? 7 : 8;
  const unique = lanes.reduce((n, l) => n + l.length, 0);
  const count = Math.max(1, Math.ceil(room / MAX_BALLS), Math.min(Math.round(room / size), unique * (focus === "warmup" ? 1 : 2)));

  const laps: Pick[][] = [];
  for (let left = count; left > 0;) {
    const lap: Pick[] = [];
    // Fewer blocks than groups: spread them from the shortest to the longest.
    const order = left < lanes.length
      ? Array.from({ length: left }, (_, i) => lanes[left === 1 ? Math.floor(lanes.length / 2) : Math.round((i * (lanes.length - 1)) / (left - 1))])
      : lanes;
    for (let depth = 0; lap.length < Math.min(left, unique); depth++) {
      const before = lap.length;
      for (const lane of order) if (lane[depth] && lap.length < left) lap.push(lane[depth]);
      if (lap.length === before) break;
    }
    laps.push(lap.sort((a, b) => a.order - b.order));
    left -= lap.length;
  }

  const used = { short: 0, long: 0 };
  const picks = laps.flatMap((lap, i) => lap.map((p) => ({ ...p, lap: i })));
  const counts = splitEven(room, picks.length);
  const work = picks.map((p, i): PracticeBlock => {
    const kind = kindOf(p.club.group);
    const balls = counts[i];
    const isLast = i === picks.length - 1;
    const words: Words =
      focus === "feel" ? (kind === "long" ? FEEL.long[used.long++ % FEEL.long.length] : FEEL.short[used.short++ % FEEL.short.length])
      : focus === "distance" ? (kind === "wedge" ? DISTANCE[p.swing] : p.lap % 2 === 1 ? DISTANCE_SOFT : DISTANCE.full)
      : focus === "accuracy" ? (p.lap % 2 ? AIM_AGAIN : AIM)[kind]
      : focus === "pressure" ? (p.lap % 2 ? PRESSURE_AGAIN : PRESSURE)[kind]
      : focus === "warmup" ? (isLast && kind === "long" ? FIRST_TEE : EASY)
      : (p.lap % 2 ? MIX_AGAIN : MIX)[kind];
    let score: BlockScore | undefined;
    if (focus === "accuracy" || focus === "pressure") {
      const need = Math.max(1, Math.round(balls * PASS[focus][skill]));
      score = { need, ...(kind === "long" ? { fairway: SIZES[skill].fairway } : { radius: SIZES[skill][kind] }) };
    }
    const numbered = focus === "distance" || (!!score && kind !== "long");
    const base: PracticeBlock = {
      id: `quiz-${i + 1}`, section: SECTION[p.club.group], area: AREA[kind], club: p.club.name, balls, unit: "balls", ...words,
      ...(score ? { score } : {}),
    };
    if (kind === "wedge") {
      return withWedges(base, p.club, `quiz-${p.swing}`, (w) => ({ ...words, ...(numbered ? { yards: wedgeCarry(w, p.swing) } : {}) }));
    }
    if (!numbered) return base;
    return { ...base, yards: carryOf(p.club) - (focus === "distance" && p.lap % 2 === 1 ? 10 : 0) };
  });

  return done([...warm, ...work, ...(test ? [test] : [])]);
}

// ─── Result card ─────────────────────────────────────────────────────────────

export interface QuizLine { part: "Warm-up" | "Focus" | "Finish"; clubs: string; sub: string; balls: number }

const span = (list: number[]) => {
  const lo = Math.min(...list), hi = Math.max(...list);
  return lo === hi ? `${lo}` : `${lo} to ${hi}`;
};

function clubNames(blocks: PracticeBlock[]): string {
  const names = Array.from(new Set(blocks.map((b) => (b.area === "wedges" ? "Wedge" : b.club))));
  return names.length <= 3 ? names.join(", ") : `${names[0]} to ${names[names.length - 1]}`;
}

/** The session in 3 to 5 lines: warm-up, the clubs by kind, the final test. */
export function quizLines(blocks: PracticeBlock[], focus: QuizFocus): QuizLine[] {
  const line = (part: QuizLine["part"], list: PracticeBlock[], sub: string): QuizLine[] =>
    list.length ? [{ part, clubs: clubNames(list), sub, balls: totalBalls(list) }] : [];
  const warm = blocks.filter((b) => b.section === "Warm-up");
  const test = blocks.filter((b) => b.id === FINAL_TEST_ID);
  const work = blocks.filter((b) => !warm.includes(b) && !test.includes(b));
  const groups = [
    work.filter((b) => b.area === "wedges"),
    work.filter((b) => b.area === "irons" || b.area === "control"),
    work.filter((b) => b.area === "tee-shots"),
  ];
  const subOf = (list: PracticeBlock[]): string => {
    const s = list[0]?.score;
    const yards = list.flatMap((b) => (b.yards ? [b.yards] : []));
    if (s?.fairway) return `Scored, ${s.fairway} yd fairway`;
    if (s?.radius) return `Scored, inside ${s.radius} yds`;
    if (focus === "distance" && yards.length) return `Carry ${span(yards)} yds`;
    if (focus === "feel") return "Slow swings";
    if (focus === "warmup") return "Easy swings";
    return "Pick a target every ball";
  };
  return [
    ...line("Warm-up", warm, "Loosen up"),
    ...groups.flatMap((g) => line("Focus", g, subOf(g))),
    ...line("Finish", test, test[0]?.score ? `Final test, pass ${test[0].score.need} of ${test[0].balls}` : ""),
  ].map((l) => (l.part === "Finish" && test[0]?.wedges ? { ...l, clubs: "Wedge" } : l));
}

// ─── On this device ──────────────────────────────────────────────────────────

// "I don't know" on the handicap card, so it never asks again. Adding a
// handicap in Profile takes over from it.
const NO_HANDICAP_KEY = "range-rat:quiz-no-handicap";
export function skippedHandicap(): boolean {
  try { return localStorage.getItem(NO_HANDICAP_KEY) === "1"; } catch { return true; }
}
export function rememberNoHandicap(): void {
  try { localStorage.setItem(NO_HANDICAP_KEY, "1"); } catch {}
}
