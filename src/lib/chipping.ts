// Chipping area. Built around how golfers really practice around the green:
// drop a few balls, chip them, walk up, look, rake them back, go again. So the
// app asks for one tap per set ("how many finished inside the circle?"), never
// one per ball. Circles are sized the way coaches mark them on the green
// (a club laid down is about 3 ft): 6 ft for chips, 10 ft for pitches, flops
// and bunker shots.
//
// Up and Down is the pressure game: one ball per hole, chip and putt out,
// par 2 per hole, 9, 18 or unlimited holes. Players pick the spot; with friends
// the hole winner picks the next one. UPDOWN_HOLES are suggestions, not rules.

export type ChipMode = "mix" | "ladder";

export interface ChipStation {
  id: string;
  name: string;      // "Bump and run"
  distance: string;  // "5-15 yds"
  lie: string;       // "From the fringe"
  club: string;      // "8 or 9 iron"
  circleFt: number;  // 6 or 10
  find: string;      // where to drop the balls
  cue: string;       // one technique thought
}

export const SETS_PER_STATION = 3;
export const BALL_OPTIONS = [2, 3, 5];
export const DEFAULT_BALLS = 3;

const BUMP: ChipStation = {
  id: "bump", name: "Bump and run", distance: "5-15 yds", lie: "From the fringe", club: "8 or 9 iron", circleFt: 6,
  find: "Pick a hole with lots of green between you and it. Drop on the fringe or first cut.",
  cue: "Putting stroke with a lofted club. Land it a pace onto the green and let it roll.",
};
const CHIP: ChipStation = {
  id: "chip", name: "Standard chip", distance: "10-20 yds", lie: "Just off the green", club: "PW or gap wedge", circleFt: 6,
  find: "Short grass just off the green, with the hole in the middle of the green.",
  cue: "Ball back, weight left, hands ahead. Brush the grass and hold the finish.",
};
const ROUGH: ChipStation = {
  id: "rough", name: "From the rough", distance: "10-20 yds", lie: "Greenside rough", club: "Sand or gap wedge", circleFt: 6,
  find: "Drop into the thicker grass by the green. Play it as it lies, no fluffing it up.",
  cue: "A little steeper, hit down through it, and plan for extra roll.",
};
const PITCH: ChipStation = {
  id: "pitch", name: "Pitch", distance: "20-30 yds", lie: "Fairway", club: "Gap or sand wedge", circleFt: 10,
  find: "Step back to the fairway or practice area, with a few paces of green to land on.",
  cue: "Hinge the wrists going back, turn through. Same speed back and through.",
};
const FLOP: ChipStation = {
  id: "flop", name: "High and soft", distance: "10-20 yds", lie: "Over a bunker or to a tight pin", club: "Lob or sand wedge", circleFt: 10,
  find: "Pick a pin with little green to work with, ideally over a bunker or a mound.",
  cue: "Open the face, then take your grip. Commit to the swing and let the bounce slide under.",
};
export const BUNKER: ChipStation = {
  id: "bunker", name: "Bunker", distance: "10-20 yds", lie: "Greenside bunker", club: "Sand wedge", circleFt: 10,
  find: "Any flat lie in a greenside bunker.",
  cue: "Open face, feet dug in, splash the sand two inches behind the ball. Full finish.",
};

const LADDER: ChipStation[] = [
  { id: "l1", name: "Ladder 1", distance: "5-8 yds", lie: "Just off the green", club: "Same club all ladder", circleFt: 6,
    find: "Choose one hole and one club. Start a few paces off the green.",
    cue: "Tiny swing. Watch how far it rolls after it lands." },
  { id: "l2", name: "Ladder 2", distance: "10-13 yds", lie: "Step back", club: "Same club all ladder", circleFt: 6,
    find: "Same hole, same club. Take a few steps back.",
    cue: "Same landing spot idea, a bit longer swing. Let the roll do the work." },
  { id: "l3", name: "Ladder 3", distance: "15-18 yds", lie: "Step back", club: "Same club all ladder", circleFt: 6,
    find: "Same hole, same club. Step back again.",
    cue: "Pick your landing spot first, then rehearse the swing that carries there." },
  { id: "l4", name: "Ladder 4", distance: "20-25 yds", lie: "Step back", club: "Same club all ladder", circleFt: 10,
    find: "Same hole, same club. Back to the longest one.",
    cue: "Bigger turn, same tempo. Speed is the whole game from here." },
];

export function buildStations(mode: ChipMode, bunker: boolean): ChipStation[] {
  if (mode === "ladder") return LADDER;
  return bunker ? [BUMP, CHIP, ROUGH, PITCH, FLOP, BUNKER] : [BUMP, CHIP, ROUGH, PITCH, FLOP];
}

export const CHIP_MODES: { value: ChipMode; label: string; blurb: string }[] = [
  { value: "mix", label: "Shot Mix", blurb: "Bump and run, chip, rough, pitch, high and soft. Find your weak shot." },
  { value: "ladder", label: "Distance Ladder", blurb: "One club from 5 to 25 yds. Learn how far it rolls out." },
];

export function modeLabel(mode: ChipMode): string {
  return CHIP_MODES.find((m) => m.value === mode)?.label ?? "Chipping";
}

// Rough time: drop, hit, walk up, rake back. About 40 seconds per ball.
export function estimateMinutes(stations: number, balls: number): number {
  return Math.max(5, Math.round((stations * SETS_PER_STATION * balls * 40) / 60 / 5) * 5);
}

export function setPrompt(setNumber: number): string {
  if (setNumber === 1) return "Feel it out. Watch the first one land.";
  if (setNumber === SETS_PER_STATION) return "Last set. Make these count.";
  return "Same shot. Pick the same landing spot.";
}

// ─── Results ──────────────────────────────────────────────────────────────────

export interface ChipSet {
  balls: number;
  inside: number | null; // null = skipped (reps only)
}

export interface ChipStationResult {
  stationId: string;
  sets: ChipSet[];
}

export interface ChipSummary {
  balls: number;   // every ball hit, skipped sets included
  scored: number;  // balls in scored sets
  inside: number;
  pct: number | null; // null when nothing was scored
}

export function summarizeSets(sets: ChipSet[]): ChipSummary {
  const balls = sets.reduce((a, s) => a + s.balls, 0);
  const scoredSets = sets.filter((s) => s.inside !== null);
  const scored = scoredSets.reduce((a, s) => a + s.balls, 0);
  const inside = scoredSets.reduce((a, s) => a + (s.inside ?? 0), 0);
  return { balls, scored, inside, pct: scored > 0 ? Math.round((inside / scored) * 100) : null };
}

export function summarizeAll(results: ChipStationResult[]): ChipSummary {
  return summarizeSets(results.flatMap((r) => r.sets));
}

// The shot to start with next time: lowest % inside, needs at least one scored set
export function weakestStation(results: ChipStationResult[], stations: ChipStation[]): ChipStation | null {
  let worst: { st: ChipStation; pct: number } | null = null;
  for (const r of results) {
    const s = summarizeSets(r.sets);
    const st = stations.find((x) => x.id === r.stationId);
    if (!st || s.pct === null) continue;
    if (!worst || s.pct < worst.pct) worst = { st, pct: s.pct };
  }
  return worst && results.length > 1 ? worst.st : null;
}

// ─── Up and Down ─────────────────────────────────────────────────────────────

export interface UpDownHole {
  n: number;
  lie: string;
  distance: string;
  note: string;
}

// Suggested spots, one per hole, cycling past 9. Mixed lies and distances.
export const UPDOWN_HOLES: UpDownHole[] = [
  { n: 1, lie: "Fringe", distance: "10 yds", note: "Lots of green to work with. Run it up." },
  { n: 2, lie: "Light rough", distance: "15 yds", note: "Pick a landing spot and trust the roll." },
  { n: 3, lie: "Fairway", distance: "25 yds", note: "A real pitch. Carry it onto the green." },
  { n: 4, lie: "Short-sided rough", distance: "10 yds", note: "Little green. Go high and soft." },
  { n: 5, lie: "Uphill lie", distance: "15 yds", note: "Ball flies higher and stops quicker. Hit it firmer." },
  { n: 6, lie: "Thick rough", distance: "10 yds", note: "Dig it out and expect it to run." },
  { n: 7, lie: "Downhill lie", distance: "15 yds", note: "Comes out low and runs. Land it short." },
  { n: 8, lie: "Bunker (or deep rough)", distance: "15 yds", note: "Splash it out. Deep rough if there's no bunker." },
  { n: 9, lie: "Fairway", distance: "35 yds", note: "The long one. Commit to a number." },
];

export const PAR_PER_HOLE = 2;
// Strokes: chip-in 1, up and down 2, three 3, four or more counted as 4
export const UPDOWN_OPTIONS: { strokes: number; label: string }[] = [
  { strokes: 1, label: "Chip-in" },
  { strokes: 2, label: "Up and down" },
  { strokes: 3, label: "3 shots" },
  { strokes: 4, label: "4+" },
];

export interface UpDownPlayer {
  name: string;
  strokes: (number | undefined)[]; // per hole
}

export function upDownScore(strokes: (number | undefined)[]) {
  const played = strokes.filter((s): s is number => s !== undefined);
  const total = played.reduce((a, b) => a + b, 0);
  return {
    played: played.length,
    total,
    toPar: total - played.length * PAR_PER_HOLE,
    upAndDowns: played.filter((s) => s <= PAR_PER_HOLE).length,
    chipIns: played.filter((s) => s === 1).length,
  };
}

export function toParLabel(n: number): string {
  return n === 0 ? "E" : n > 0 ? `+${n}` : String(n);
}

// Head to head: whoever won the last hole (fewest strokes) picks where the next
// one is played from. A halved hole keeps the same picker. `first` picks hole 1.
export function pickerFor(players: UpDownPlayer[], hole: number, first: number): number {
  let picker = first;
  for (let h = 0; h < hole; h++) {
    const strokes = players.map((p) => p.strokes[h]);
    if (strokes.some((s) => s === undefined)) break;
    const low = Math.min(...(strokes as number[]));
    const winners = strokes.flatMap((s, i) => (s === low ? [i] : []));
    if (winners.length === 1) picker = winners[0];
  }
  return picker;
}
