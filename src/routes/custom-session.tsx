import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, GripVertical, Minus, Pencil, Plus, Search, Shuffle, Target, Trash2, X } from "lucide-react";
import {
  FREE_LIMIT, isAtFreeLimit, loadFavoritesAsync, renameFavoriteAsync, replaceCustomSessionAsync, saveCustomSessionAsync,
  type Favorite,
} from "@/lib/favorites";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { CANONICAL_CLUBS, DEFAULT_FAIRWAY, DRILLS_BY_GOAL, GOALS, type ChipLie, type ClubGroup, type PuttBreak, type RandomClub, type SessionDrill, type ShortSpec } from "@/lib/drills";
import {
  BREAKS, CHIP_CHIPS_YDS, CHIP_CIRCLES_FT, LAG_CIRCLE_FT, LIES, PUTT_CHIPS_FT, clampShort, distUnit, lieLabel, sectionForShort, setsOf, shortTag,
} from "@/lib/shortGame";
import { fetchPlayableBag, fetchYardages, type Club, type YardageMap } from "@/lib/db";
import { standardCarry } from "@/lib/shots";
import { MAX_TARGET_YARDS } from "@/lib/practicePlan";
import { RANDOM_MAX_YARDS, RANDOM_MIN_YARDS, RANDOM_PRESETS, mixClubs } from "@/lib/randomTargets";
import { useYardRounding } from "@/lib/yardRounding";
import { sortLongestFirst } from "@/lib/clubOrder";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { DispersionPicker, FairwayPicker, ShortTarget } from "@/components/DispersionCircle";
import { flyBall } from "@/lib/flyBall";
import { CARD_SURFACE } from "@/components/NavCard";
import { StartButtons } from "@/components/SessionStart";
import { SimSwitch } from "@/components/SimSwitch";
import { saveSimMode, startSimMode } from "@/lib/simMode";
import { addTrainingAid, cleanAidName, fetchTrainingAids, loadCachedAids, MAX_AID_LENGTH } from "@/lib/trainingAids";
import { FREE_TEST_LIMIT, atFreeTestLimit, newTestId, saveCustomTest, syncCustomTests } from "@/lib/customTests";
import { track } from "@/lib/trackEvent";
import { builderDraft, practiceInProgress, putUnsavedRun } from "@/lib/unsavedRun";

export const Route = createFileRoute("/custom-session")({
  // ?mode=test builds a test for the Test tab: every block is scored.
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode === "test" ? ("test" as const) : undefined,
    // ?edit=<id> opens a saved session with all its blocks loaded.
    edit: typeof search.edit === "string" && /^(custom|fav)-[\w-]{1,40}$/.test(search.edit) ? search.edit : undefined,
    // ?draft=1 opens the session a quiz just built, not saved yet.
    draft: search.draft === "1" || search.draft === 1 || search.draft === true ? true : undefined,
    // ?add=putt or chip, from the Putting Green and Chipping: blocks start as that kind.
    add: search.add === "putt" || search.add === "chip" ? (search.add as "putt" | "chip") : undefined,
  }),
  component: CustomSessionBuilderPage,
});

// ─── Clubs ────────────────────────────────────────────────────────────────────

const ANY_CLUB = "Any club";
const DEFAULT_CLUBS = ["Driver", "3 Wood", "5 Iron", "7 Iron", "9 Iron", "Pitching Wedge", "Sand Wedge"];
const BALL_CHIPS = [5, 10, 15];
const DEFAULT_RADIUS = 5;
// Keeps a session focused: past this many blocks it reads like a chore.
export const MAX_BLOCKS = 12;
const DEFAULT_PUTT_FT = 6;
const DEFAULT_CHIP_YDS = 10;
const DEFAULT_CHIP_CIRCLE = 6;

type BlockKind = "full" | "putt" | "chip";
const KINDS: { value: BlockKind; label: string }[] = [
  { value: "full", label: "Full swing" },
  { value: "putt", label: "Putting" },
  { value: "chip", label: "Chipping" },
];

interface ClubOption {
  name: string;  // stored on the block and shown in the runner
  short: string; // chip label
  group?: ClubGroup;
  carry?: number;   // the golfer's saved carry (Yardages), fills the block's target
  typical?: number; // a standard carry for this club, the starting point when nothing is saved
  noTarget?: boolean; // putter: no target yardage
}

// Club and yardage blocks draw from every club with a carry: the golfer's
// saved one, else the standard estimate for that club.
function randomPool(clubs: ClubOption[]): RandomClub[] {
  return clubs
    .filter((c) => !c.noTarget)
    .map((c) => ({ name: c.name, carry: c.carry ?? c.typical ?? 0 }))
    .filter((c) => c.carry > 0);
}

const MIX_CLUB = "Mixed clubs";

// Opens Dial in from the Add block sheet without losing unsaved blocks.
const DialInContext = createContext<() => void>(() => {});

// Range (simple) or Sim mode (launch monitor numbers on scored full swing blocks).
const SimContext = createContext(false);

// The edit sheet's rows already name each field, so the labels inside hide.
const HideLabelsContext = createContext(false);

function canonicalFor(id: string | undefined, name: string) {
  return CANONICAL_CLUBS.find((c) => c.id === id) ?? CANONICAL_CLUBS.find((c) => c.name === name);
}

function shortName(name: string, id?: string): string {
  const canon = canonicalFor(id, name);
  if (!canon) return name;
  if (canon.id === "driver") return "Driver";
  return canon.id.toUpperCase().replace(/I$/, "i").replace(/H$/, "h").replace(/W$/, "w");
}

// Only clubs in the golfer's bag, longest first: driver, woods, hybrids,
// irons, wedges, putter. An empty bag falls back to a few common clubs.
function clubOptions(bag: Club[], yardages: YardageMap, round: (n: number) => number): ClubOption[] {
  const source: Club[] = bag.length > 0
    ? bag
    : DEFAULT_CLUBS.map((name) => {
        const canon = canonicalFor(undefined, name)!;
        return { id: canon.id, name, type: canon.id === "driver" ? "driver" : canon.type };
      });
  const seen = new Set<string>();
  return sortLongestFirst(source.filter((c) => c.name && !seen.has(c.name) && seen.add(c.name)))
    .map((c) => {
      const saved = yardages[c.id]?.fullSwing;
      const noTarget = c.type === "putter" || /putter/i.test(c.name);
      return {
        name: c.name,
        short: shortName(c.name, c.id),
        group: canonicalFor(c.id, c.name)?.group,
        ...(saved && saved > 0 && !noTarget ? { carry: round(saved) } : {}),
        ...(noTarget ? { noTarget } : { typical: standardCarry(c) }),
      };
    });
}

// Small label over each block, from its club. Order is never changed.
function sectionFor(group: ClubGroup | undefined): string {
  if (group === "wedges") return "Wedges";
  if (group === "short-irons" || group === "long-irons") return "Irons";
  if (group === "woods") return "Woods";
  if (group === "driver") return "Tee shots";
  return "Practice";
}

// ─── Drill library ────────────────────────────────────────────────────────────

interface LibraryDrill {
  name: string;
  tip: string;
  category: string;
  clubTips?: Partial<Record<ClubGroup, string>>;
}

const WARM_UP_DRILLS: LibraryDrill[] = [
  { name: "Easy Half Swings", tip: "Half swings, focus on tempo and clean contact.", category: "Warm up" },
  { name: "Short Chips", tip: "Pick a target 15 ft out.", category: "Warm up" },
  { name: "Stock Shot", tip: "Full but smooth swings. Lock in your stock shot.", category: "Warm up" },
];

const LIBRARY: LibraryDrill[] = [
  ...WARM_UP_DRILLS,
  ...GOALS.flatMap(({ value, label }) =>
    DRILLS_BY_GOAL[value].map((d) => ({ name: d.name, tip: d.description, category: label, clubTips: d.clubDescriptions })),
  ),
];

const LIBRARY_CATEGORIES = ["All", ...Array.from(new Set(LIBRARY.map((d) => d.category)))];

// ─── Builder block ────────────────────────────────────────────────────────────

interface BlockValue {
  club: string; // "" until a club is picked
  group?: ClubGroup;
  balls: number;
  focus: string;
  tip: string;
  aid: string;
  // Score this block: Hit / Miss buttons in the runner, pass with `need` hits.
  scored: boolean;
  need: number;
  target: string;
  radius?: number;  // dispersion circle in yards
  // Full swing scoring target: the green circle, or a fairway `fw` yds wide
  // with an optional carry window (cmin to cmax, off by default).
  aim?: "green" | "fairway";
  fw?: number;
  carryOn?: boolean;
  cmin?: number;
  cmax?: number;
  cref?: number; // the target the carry window was set around, so it can follow
  oneShot: boolean; // a single Make or Miss pressure shot
  yards?: number;   // target carry; filled from the club's saved yardage
  // Random block: a new target every ball inside rmin to rmax. "yardage"
  // shows only the number; "mix" (Club and yardage) shows a club and a number.
  random: boolean;
  rmode: "yardage" | "mix";
  rmin: number;
  rmax: number;
  // Putting and chipping. `dist` is feet on a putt, yards on a chip.
  kind: BlockKind;
  dist: number;
  brk: PuttBreak;
  lag: boolean;       // putt: Hit = inside 3 ft instead of holed
  chipCircle: number; // chip: circle in feet
  updown: boolean;    // chip: Hit = up and down
  lie?: ChipLie;      // chip: where it's played from, or any lie
  streak: boolean;    // putt: every ball in a row, a miss starts it over
  setSize: number;    // putt and chip: balls in a set, scored once per set. 0 = ball by ball
}

// In a row putts have no pass mark: all of them have to drop.
function isStreak(b: BlockValue) {
  return b.kind === "putt" && b.streak;
}

interface BuilderBlock extends BlockValue {
  key: string;
  // Edit mode: the saved block this came from and its builder value when
  // loaded. An untouched block is saved back exactly as it was.
  orig?: { drill: SessionDrill; value: string };
}

function newKey() {
  return `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function clampBalls(n: number) {
  return Math.max(1, Math.min(200, Math.round(n) || 1));
}

// Default pass mark when scoring is turned on: 70% of the balls, rounded up.
function defaultNeed(balls: number) {
  return Math.max(1, Math.ceil(balls * 0.7));
}

function isRandom(b: BlockValue) {
  return b.kind === "full" && b.random;
}

function ballsOf(b: BlockValue) {
  return b.oneShot && !isRandom(b) ? 1 : b.balls;
}

function sectionOf(b: BlockValue): string {
  if (b.kind !== "full") return sectionForShort(b.kind);
  return b.random ? "Random" : sectionFor(b.group);
}

function defaultCue(b: BlockValue): string {
  if (b.kind === "putt") {
    if (b.streak && b.scored) return "Make them in a row. A miss starts it over.";
    if (b.oneShot && b.scored) return "One putt. Make it count.";
    return b.lag ? "Speed first. Die it at the hole." : "Pick your line. Roll it in.";
  }
  if (b.kind === "chip") {
    if (b.updown) return "Chip it close, then hole the putt.";
    return "Pick a landing spot. Land it there.";
  }
  if (b.random) return "New number every ball. Commit to it.";
  return b.oneShot && b.scored ? "One shot. Make it count." : "Hit to a target";
}

// The pass mark never goes over the block's ball count.
function needFor(b: BlockValue) {
  if (isStreak(b)) return b.balls;
  return b.oneShot && !isRandom(b) ? 1 : Math.min(Math.max(1, b.need), b.balls);
}

function ballsLabel(n: number) {
  return `${n} ${n === 1 ? "ball" : "balls"}`;
}

// The builder fields of a block, for spotting changes in edit mode.
function valueKey(b: BlockValue): string {
  const { key: _k, orig: _o, ...v } = b as BuilderBlock;
  return JSON.stringify(v);
}

// A "Wedge" block keeps its pick of wedges while its club, cue, tip and target
// are as loaded. Changing one of those makes it a normal one club block.
function wedgePickOf(b: BuilderBlock): Pick<SessionDrill, "wedges" | "wedgeGroup"> | null {
  if (!b.orig?.drill.wedges?.length || b.kind !== "full" || b.random) return null;
  const was = JSON.parse(b.orig.value) as BlockValue;
  if (b.club !== was.club || b.focus !== was.focus || b.tip !== was.tip || b.yards !== was.yards) return null;
  const { wedges, wedgeGroup } = b.orig.drill;
  return { wedges, ...(wedgeGroup ? { wedgeGroup } : {}) };
}

// A named putting drill keeps its name, gate or ladder until its distance,
// break or what counts as a hit is changed. Then it's a normal putt.
function namedDrillOf(b: BlockValue & Pick<BuilderBlock, "orig">): Partial<ShortSpec> | null {
  const short = b.orig?.drill.short;
  if (!short?.name || b.kind !== short.kind) return null;
  const was = JSON.parse(b.orig!.value) as BlockValue;
  if (b.dist !== was.dist || b.brk !== was.brk || b.lag !== was.lag || b.streak !== was.streak || b.scored !== was.scored) return null;
  // "Make 10 in a Row" can't be called that with another count
  if (b.streak && b.balls !== was.balls) return null;
  return { name: short.name, ...(short.gate ? { gate: true as const } : {}), ...(short.ladder ? { ladder: short.ladder } : {}) };
}

// A ladder is passed on one run, so more balls means more runs, not a higher mark.
function ladderNeed(b: BlockValue & Pick<BuilderBlock, "orig">, ladder: number): number {
  const was = b.orig?.drill;
  return Math.min(ladder, was?.score && b.balls !== was.balls ? was.score.need : needFor(b));
}

function toDrills(blocks: BuilderBlock[], clubs: ClubOption[]): SessionDrill[] {
  return blocks.map((b): SessionDrill => {
    if (b.orig && valueKey(b) === b.orig.value) {
      // Unchanged since it was loaded: keep the saved block.
      return b.orig.drill.id && b.orig.drill.id !== b.key ? { ...b.orig.drill, id: b.key } : b.orig.drill;
    }
    const base = {
      id: b.key,
      drillName: b.focus.trim() || defaultCue(b),
      description: b.tip.trim(),
      balls: ballsOf(b),
      unit: "balls",
      section: sectionOf(b),
      ...(b.aid ? { aid: b.aid } : {}),
    };
    const target = b.target.trim() ? { target: b.target.trim() } : {};
    if (b.kind !== "full") {
      const kind = b.kind;
      const named = namedDrillOf(b);
      const radius = kind === "putt" ? (b.lag && !b.streak ? LAG_CIRCLE_FT : undefined) : b.updown ? undefined : b.chipCircle;
      return {
        ...base,
        club: kind === "putt" ? "Putter" : b.club || ANY_CLUB,
        short: { kind, dist: clampShort(kind, b.dist), ...(kind === "putt" ? { brk: b.brk } : b.lie ? { lie: b.lie } : {}), ...(named ?? {}) },
        ...(b.setSize && !(b.scored && (b.oneShot || isStreak(b))) ? { setSize: b.setSize } : {}),
        ...(b.scored
          ? { score: { need: named?.ladder ? ladderNeed(b, named.ladder) : needFor(b), ...target, ...(radius ? { radius } : {}), ...(kind === "chip" && b.updown ? { updown: true } : {}), ...(isStreak(b) ? { streak: true } : {}) } }
          : {}),
      };
    }
    return {
      ...base,
      club: b.random ? (mixFor(b, clubs).length ? MIX_CLUB : ANY_CLUB) : b.club || ANY_CLUB,
      ...(!b.random && b.yards && b.club && b.club !== ANY_CLUB ? { yards: b.yards } : {}),
      ...(b.random ? { random: randomSpecFor(b, clubs) } : {}),
      ...(b.scored
        ? { score: { need: needFor(b), ...target, ...scoreAim(b) } }
        : {}),
      ...(wedgePickOf(b) ?? {}),
    };
  });
}

// The target part of a full swing score: a fairway (with its carry window
// when on) or the dispersion circle.
function scoreAim(b: BlockValue): { radius?: number; fairway?: number; carry?: { min: number; max: number } } {
  if (b.aim === "fairway") {
    const fairway = b.fw ?? DEFAULT_FAIRWAY;
    const win = carryWindow(b);
    return { fairway, ...(b.carryOn && win.min < win.max ? { carry: win } : {}) };
  }
  return b.radius ? { radius: b.radius } : {};
}

// The carry window, or a default around the block's target (20 yds wide).
function carryWindow(b: BlockValue): { min: number; max: number } {
  const mid = b.yards ?? 250;
  const fit = (n: number) => Math.max(1, Math.min(MAX_TARGET_YARDS, n));
  const min = fit(b.cmin ?? mid - 10);
  const max = fit(b.cmax ?? mid + 10);
  return { min: Math.min(min, max), max: Math.max(min, max) };
}

// A change to a block. When the target moves, a carry window already set moves
// with it: 240 to 260 around 250 becomes 220 to 240 around 230.
function patchBlock<T extends BlockValue>(b: T, patch: Partial<BlockValue>): T {
  const next = { ...b, ...patch };
  if (patch.cmin !== undefined || patch.cmax !== undefined) return { ...next, cref: next.yards ?? b.cref ?? 250 };
  if (patch.yards === undefined || next.cmin === undefined || next.cmax === undefined) return next;
  const by = b.cref === undefined ? 0 : patch.yards - b.cref;
  return { ...next, cmin: next.cmin + by, cmax: next.cmax + by, cref: patch.yards };
}

// The clubs a Club and yardage block draws from (none for Yardage only).
function mixFor(b: BlockValue, clubs: ClubOption[]): RandomClub[] {
  if (b.rmode !== "mix") return [];
  return mixClubs(randomPool(clubs), Math.min(b.rmin, b.rmax), Math.max(b.rmin, b.rmax));
}

function randomSpecFor(b: BlockValue, clubs: ClubOption[]) {
  const min = Math.min(b.rmin, b.rmax), max = Math.max(b.rmin, b.rmax);
  const mix = mixFor(b, clubs);
  return mix.length ? { min, max, mode: "mix" as const, clubs: mix } : { min, max, mode: "yardage" as const };
}

// A saved block back into builder fields (edit mode). The reverse of toDrills.
const GROUP_FOR_SECTION: Record<string, ClubGroup> = { Wedges: "wedges", Irons: "short-irons", Woods: "woods", "Tee shots": "driver" };

function fromDrill(d: SessionDrill): BuilderBlock {
  const score = d.score;
  const short = d.short;
  const random = !short && !!d.random;
  const kind: BlockKind = short?.kind ?? "full";
  const balls = clampBalls(d.balls || 1);
  const value: BlockValue = {
    club: kind === "putt" ? "" : random ? "" : d.club === ANY_CLUB ? ANY_CLUB : d.club || "",
    group: kind === "full" && !random ? (canonicalFor(undefined, d.club)?.group ?? (d.section ? GROUP_FOR_SECTION[d.section] : undefined)) : undefined,
    balls,
    focus: "",
    tip: d.description ?? "",
    aid: d.aid ?? "",
    scored: !!score,
    need: score ? Math.max(1, Math.min(score.need, balls)) : defaultNeed(balls),
    target: score?.target ?? "",
    radius: kind === "full" ? (score ? score.radius ?? (score.fairway ? DEFAULT_RADIUS : undefined) : DEFAULT_RADIUS) : DEFAULT_RADIUS,
    ...(kind === "full" && score?.fairway
      ? { aim: "fairway" as const, fw: score.fairway, ...(score.carry ? { carryOn: true, cmin: score.carry.min, cmax: score.carry.max, cref: d.yards } : {}) }
      : {}),
    oneShot: !!score && balls === 1 && !random,
    ...(kind === "full" && !random && d.yards ? { yards: d.yards } : {}),
    random,
    rmode: d.random && d.random.mode !== "yardage" ? "mix" : "yardage",
    rmin: d.random?.min ?? 100,
    rmax: d.random?.max ?? 150,
    kind,
    dist: short ? short.dist : DEFAULT_PUTT_FT,
    brk: short?.brk ?? "straight",
    lag: kind === "putt" && !!score?.radius,
    chipCircle: kind === "chip" && score?.radius ? score.radius : DEFAULT_CHIP_CIRCLE,
    updown: kind === "chip" && !!score?.updown,
    ...(short?.lie ? { lie: short.lie } : {}),
    streak: kind === "putt" && !!score?.streak,
    setSize: short && d.setSize ? d.setSize : 0,
  };
  // Putts keep "Putter" off the club picker; chips with Any club stay Any.
  if (kind === "chip") value.club = d.club || ANY_CLUB;
  // A typed cue stays; the automatic one is left blank so it keeps following the block.
  if (d.drillName && d.drillName !== defaultCue(value)) value.focus = d.drillName;
  return { ...value, key: d.id || newKey(), orig: { drill: d, value: valueKey(value) } };
}

// "Wedges · 30 balls", "Wedges and Irons · 40 balls", "Full bag · 60 balls".
function autoName(blocks: BuilderBlock[], isTest: boolean): string {
  const balls = blocks.reduce((s, b) => s + ballsOf(b), 0);
  const sections = Array.from(new Set(blocks.map(sectionOf)));
  const one: Record<string, string> = { Wedges: "Wedge", Irons: "Iron", Woods: "Wood", "Tee shots": "Driver", Practice: "Range", Random: "Random", Putting: "Putting", Chipping: "Chipping" };
  let label: string;
  if (blocks.length === 0) label = isTest ? "My test" : "My session";
  else if (sections.length === 1) label = isTest ? `${one[sections[0]]} test` : sections[0];
  else if (sections.length === 2) label = `${sections[0]} and ${sections[1]}${isTest ? " test" : ""}`;
  else label = isTest ? "Full bag test" : "Full bag";
  return blocks.length ? `${label} · ${balls} balls` : label;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function CustomSessionBuilderPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const isTest = search.mode === "test";
  const editId = isTest ? undefined : search.edit;
  const backTo = isTest ? "/tests" : "/practice";
  // Edit mode: the saved session being changed, and its blocks as saved.
  const [editing, setEditing] = useState<Favorite | null>(null);
  const [editLoading, setEditLoading] = useState(!!editId);
  // Name your session: the last step of every save, never skipped.
  const [nameStep, setNameStep] = useState<{ andRun: boolean; changed: boolean; canSaveNew: boolean } | null>(null);
  const [fromQuiz] = useState(() => (search.draft && !isTest && !editId ? builderDraft() : null));
  const [customName, setCustomName] = useState(fromQuiz?.name ?? "");
  const [sim, setSim] = useState(() => startSimMode());
  const [blocks, setBlocks] = useState<BuilderBlock[]>(() => fromQuiz?.drills.map(fromDrill) ?? []);
  const [bag, setBag] = useState<Club[]>([]);
  const [yardages, setYardages] = useState<YardageMap>({});
  const [rounding, roundYds] = useYardRounding();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clubs = useMemo(() => clubOptions(bag, yardages, roundYds), [bag, yardages, rounding]);
  const [aids, setAids] = useState<string[]>(loadCachedAids);
  // The block being set up in the Add block sheet. Club, balls and circle size
  // stay for the next block; the rest clears after each Add.
  const blankDraft = (): BlockValue => ({
    club: "", balls: 10, focus: "", tip: "", aid: "",
    scored: isTest, need: defaultNeed(10), target: "", radius: DEFAULT_RADIUS, oneShot: false,
    random: false, rmode: "yardage", rmin: 100, rmax: 150,
    kind: search.add ?? "full", dist: search.add === "chip" ? DEFAULT_CHIP_YDS : DEFAULT_PUTT_FT,
    brk: "straight", lag: false, chipCircle: DEFAULT_CHIP_CIRCLE, updown: false, streak: false, setSize: 0,
  });
  const [draft, setDraft] = useState<BlockValue>(blankDraft);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The block open in the edit sheet, and the one just made with Add again.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newestKey, setNewestKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { isPro } = useAuth();
  const [proOpen, setProOpen] = useState(false);
  // Free account at its saved limit tapped Save: one small line, no pop-up.
  const [limitNote, setLimitNote] = useState(false);

  // Top counter: ticks up when the golf ball lands, not when Add is tapped.
  const counterRef = useRef<HTMLDivElement>(null);
  const addBarRef = useRef<HTMLButtonElement>(null);
  const [inFlight, setInFlight] = useState(0);
  const [shown, setShown] = useState({ blocks: 0, balls: 0 });
  const [bump, setBump] = useState(0);
  const [pulse, setPulse] = useState(0);

  useEffect(() => {
    fetchPlayableBag().then(setBag).catch(() => {});
    fetchYardages().then(setYardages).catch(() => {});
    fetchTrainingAids().then(setAids).catch(() => {});
  }, []);

  // Edit: load the saved session's blocks and name.
  useEffect(() => {
    if (!editId) return;
    let live = true;
    loadFavoritesAsync()
      .then((favs) => {
        if (!live) return;
        const fav = favs.find((f) => f.id === editId);
        if (!fav) {
          toast.error("Couldn't find that session.");
          navigate({ to: "/practice", search: { open: "sessions" } });
          return;
        }
        const seen = new Set<string>();
        setBlocks(fav.session.map((d) => {
          const b = fromDrill(d);
          if (seen.has(b.key)) b.key = newKey();
          seen.add(b.key);
          return b;
        }));
        setCustomName(fav.name);
        setSim(startSimMode(fav.session));
        setEditing(fav);
        setEditLoading(false);
      })
      .catch(() => {
        if (!live) return;
        toast.error("Couldn't load that session. Check your connection and try again.");
        navigate({ to: "/practice", search: { open: "sessions" } });
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const totalBalls = blocks.reduce((s, b) => s + ballsOf(b), 0);
  const name = customName.trim() || autoName(blocks, isTest);

  useEffect(() => {
    if (inFlight === 0) setShown({ blocks: blocks.length, balls: totalBalls });
  }, [blocks.length, totalBalls, inFlight]);

  const addAid = async (aidName: string) => {
    const clean = cleanAidName(aidName);
    if (!clean) return null;
    const existing = aids.find((a) => a.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    setAids((prev) => [...prev, clean]);
    try {
      setAids(await addTrainingAid(aids, clean));
    } catch {
      toast.error("Couldn't save that aid to My aids, but it's on this block.");
    }
    return clean;
  };

  const launch = (from: DOMRect | null, after?: () => void) => {
    setInFlight((n) => n + 1);
    const go = (start: DOMRect | null) =>
      flyBall(start, counterRef.current, () => {
        setInFlight((n) => n - 1);
        setBump((n) => n + 1);
        after?.();
      });
    // Typing a cue, tip or number leaves the phone keyboard up, which shifts
    // the screen while it closes, so the ball flew off screen. Close the
    // keyboard first, let the screen settle, then launch from the Add block bar.
    const el = document.activeElement as HTMLElement | null;
    const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    if (!typing) {
      go(from);
      return;
    }
    el.blur();
    window.setTimeout(() => go(addBarRef.current?.getBoundingClientRect() ?? from), 400);
  };

  const addBlock = (from: DOMRect | null) => {
    const key = newKey();
    setBlocks((prev) => [...prev, { ...draft, key }]);
    setNewestKey(key);
    setOpenKey(null);
    setSheetOpen(false);
    setDraft((d) => ({ ...d, focus: "", tip: "", aid: "", scored: isTest, target: "", oneShot: false, streak: false, need: defaultNeed(d.balls) }));
    launch(from, () => setPulse((n) => n + 1));
  };

  // Add again: a copy right below. The edit sheet moves on to the copy, with
  // its first detail open, so the club is one tap to change.
  const duplicate = (key: string) => {
    if (blocks.length >= MAX_BLOCKS) {
      toast(`${MAX_BLOCKS} blocks is the most for one ${isTest ? "test" : "session"}. Keep it focused.`);
      return;
    }
    const copyKey = newKey();
    setBlocks((prev) => {
      const i = prev.findIndex((b) => b.key === key);
      if (i < 0) return prev;
      const next = [...prev];
      // The copy is a new block, so it never reuses the saved block it came from.
      next.splice(i + 1, 0, { ...prev[i], key: copyKey, orig: prev[i].orig?.drill.short?.name ? prev[i].orig : undefined });
      return next;
    });
    setNewestKey(copyKey);
    setCopiedKey(copyKey);
    setOpenKey(copyKey);
  };

  const update = (key: string, patch: Partial<BlockValue>) =>
    setBlocks((prev) => prev.map((b) => (b.key === key ? patchBlock(b, patch) : b)));

  const remove = (key: string) => {
    const index = blocks.findIndex((b) => b.key === key);
    const removed = blocks[index];
    if (!removed) return;
    setBlocks((prev) => prev.filter((b) => b.key !== key));
    if (openKey === key) setOpenKey(null);
    toast(`Removed ${removed.club || "block"}`, {
      action: {
        label: "Undo",
        onClick: () =>
          setBlocks((prev) => (prev.some((b) => b.key === key) ? prev : [...prev.slice(0, index), removed, ...prev.slice(index)])),
      },
    });
  };

  const move = (from: number, to: number) =>
    setBlocks((prev) => {
      if (from === to || !prev[from] || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  // Save and Start both end on the Name your session step. Save lands on My
  // sessions with the session there; Start runs it. A free account already
  // keeping its one session skips the step: Start runs it unsaved.
  const save = async (andRun: boolean) => {
    if (blocks.length === 0 || saving) return;
    setSaving(true);
    if (isTest) {
      await saveTest(andRun);
      return;
    }
    try {
      // Free accounts keep FREE_LIMIT saved sessions. Practice itself
      // is never capped: at the limit, Start runs the session without saving.
      const atLimit = !isPro && isAtFreeLimit(await loadFavoritesAsync());
      if (editing) {
        const changed = JSON.stringify(toDrills(blocks, clubs)) !== JSON.stringify(editing.session);
        setNameStep({ andRun, changed, canSaveNew: !atLimit });
      } else if (atLimit && andRun) {
        if (practiceInProgress()) {
          toast("Finish or end the session you're in first. Your blocks are still here.");
        } else {
          putUnsavedRun({ name, drills: toDrills(blocks, clubs) });
          navigate({ to: "/practice", search: { once: true } });
        }
      } else if (atLimit) {
        setLimitNote(true);
      } else {
        setNameStep({ andRun, changed: true, canSaveNew: true });
      }
    } catch {
      toast.error("Couldn't check your saved sessions. Your blocks are still here, so try again.");
    }
    setSaving(false);
  };

  // The name step's button. `how` is only asked when an edit changed blocks.
  const finishSave = async (finalName: string, how: "new" | "replace") => {
    if (!nameStep || saving) return;
    const clean = finalName.trim();
    if (!clean) return;
    setSaving(true);
    try {
      const drills = toDrills(blocks, clubs);
      let id: string;
      if (editing && !nameStep.changed) {
        // Name only (or nothing): the session and its stats stay as they are.
        if (clean !== editing.name) await renameFavoriteAsync(editing.id, clean);
        id = editing.id;
      } else if (editing && how === "replace") {
        id = (await replaceCustomSessionAsync(editing, clean, drills)).id;
      } else {
        id = (await saveCustomSessionAsync(clean, drills)).id;
      }
      setNameStep(null);
      if (nameStep.andRun) {
        navigate({ to: "/practice", search: { run: id } });
      } else {
        toast.success(editing ? "Session saved." : "Saved to your Favorites.");
        navigate({ to: "/practice", search: { open: "sessions" } });
      }
    } catch {
      toast.error("Couldn't save the session. Your blocks are still here, so try again.");
      setSaving(false);
    }
  };

  // Tests go to the Test tab (custom_tests), never My sessions. Every block
  // is scored. Free accounts build FREE_TEST_LIMIT; Pro is unlimited.
  const saveTest = async (andRun: boolean) => {
    try {
      if (!isPro && atFreeTestLimit(await syncCustomTests())) {
        setSaving(false);
        setProOpen(true);
        return;
      }
      const id = newTestId();
      const drills = toDrills(blocks.map((b) => ({ ...b, scored: true })), clubs);
      await saveCustomTest({ id, name, blocks: drills, createdAt: Date.now() });
      track("custom_test_built", { blocks: drills.length, balls: totalBalls });
      if (andRun) {
        navigate({ to: "/tests", search: { run: id } });
      } else {
        toast.success("Test saved to Your tests.");
        navigate({ to: "/tests" });
      }
    } catch {
      toast.error("Couldn't save the test. Your blocks are still here, so try again.");
      setSaving(false);
    }
  };

  // Dial in leaves the builder, which keeps no draft, so ask first when
  // there are blocks on screen.
  const openDialIn = () => {
    if (blocks.length === 0) { navigate({ to: "/dial-in" }); return; }
    setOpenKey(null);
    toast("Your blocks here aren't saved yet.", {
      action: { label: "Go to Dial in", onClick: () => navigate({ to: "/dial-in" }) },
    });
  };

  return (
    <DialInContext.Provider value={openDialIn}>
    <SimContext.Provider value={sim && !isTest}>
    <div className="min-h-screen bg-background flex flex-col">
      {/* Nav bar and running total, pinned to the top */}
      <div className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border">
        <div className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
          <button
            type="button"
            onClick={() => (editId ? navigate({ to: "/practice", search: { open: "sessions" } }) : search.add === "chip" ? navigate({ to: "/chipping" })
              : search.add === "putt" ? navigate({ to: "/practice", search: { open: "putting" } })
              : navigate({ to: backTo }))}
            className="flex items-center gap-1 text-muted-foreground -ml-1 p-1"
          >
            <ChevronLeft className="h-5 w-5" />
            <span className="text-[15px] font-semibold">{isTest ? "Test" : "Practice"}</span>
          </button>
          <p className="type-label">{isTest ? "New Test" : editId ? "Edit Session" : "New Session"}</p>
          <div className="w-16" />
        </div>
        <div className="flex items-center justify-center pb-2.5">
          <div ref={counterRef} className="inline-flex items-center gap-2 rounded-full bg-muted px-3.5 py-1.5 tabular-nums">
            <span
              key={bump}
              className={cn("h-3.5 w-3.5 rounded-full border border-black/10 bg-white shadow-sm", bump > 0 && "rr-bump")}
              aria-hidden
            />
            <span key={`n-${bump}`} className={cn("text-[15px] font-bold", bump > 0 && "rr-bump")}>
              {shown.blocks} {shown.blocks === 1 ? "block" : "blocks"} · {ballsLabel(shown.balls)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex-1 px-4 pb-48">
        {!isTest && <ModeSwitch sim={sim} onChange={(on) => { setSim(on); saveSimMode(on); }} />}

        <NameField value={customName} auto={autoName(blocks, isTest)} onChange={setCustomName} />

        {isTest && (
          <p className="mt-2 text-[13px] text-muted-foreground">Every block is scored. Pass every block to pass the test.</p>
        )}

        {editLoading ? (
          <div className="mt-10 flex justify-center">
            <span className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          </div>
        ) : blocks.length === 0 ? (
          <div className="mt-8 rounded-[22px] border-2 border-dashed border-border px-6 py-10 text-center">
            <p className="type-card">Build your first block</p>
            <p className="mt-2 text-[15px] text-muted-foreground">
              Full swing, putting or chipping. Pick what to hit and how many balls, then add it to your {isTest ? "test" : "session"}. Up to {MAX_BLOCKS} blocks.
            </p>
          </div>
        ) : (
          <div className="mt-5">
            <BlockList
              blocks={blocks}
              newestKey={newestKey}
              onOpen={(key) => { setCopiedKey(null); setOpenKey(key); }}
              onChange={update}
              onRemove={remove}
              onMove={move}
              forceScored={isTest}
            />
            <p className="pt-3 text-center text-[13px] text-muted-foreground">
              Tap a block to change it. Swipe left to remove.{blocks.length > 1 && " Drag the handle to reorder."}
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="fixed bottom-0 left-0 right-0 z-10 bg-background border-t border-border px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button
          key={`pulse-${pulse}`}
          ref={addBarRef}
          type="button"
          onClick={() => {
            if (blocks.length >= MAX_BLOCKS) {
              toast(`${MAX_BLOCKS} blocks is the most for one ${isTest ? "test" : "session"}. Add balls to a block instead.`);
              return;
            }
            setSheetOpen(true);
          }}
          className={cn(
            "type-button w-full rounded-[14px] flex items-center justify-center gap-2 active:opacity-90",
            blocks.length === 0
              ? "h-14 bg-primary text-primary-foreground"
              : "h-12 border-2 border-primary bg-background text-primary",
            pulse > 0 && "rr-pulse",
          )}
        >
          <Plus className="h-5 w-5" /> Add block
          {blocks.length >= MAX_BLOCKS - 3 && (
            <span className="text-[13px] font-semibold tabular-nums opacity-70">{blocks.length} of {MAX_BLOCKS}</span>
          )}
        </button>
        {limitNote && !isPro && blocks.length > 0 && (
          <p className="mt-2 text-center text-[13px] leading-snug text-muted-foreground">
            Free accounts keep {FREE_LIMIT} favorite. Start this one without saving, or{" "}
            <button type="button" onClick={() => setProOpen(true)} className="font-bold text-gold">go Pro to save more</button>.
          </p>
        )}
        {blocks.length > 0 && (
          <div className="mt-2 grid grid-cols-[1fr_2fr] gap-2">
            <button
              type="button"
              onClick={() => save(false)}
              disabled={saving}
              className="h-14 rounded-[14px] border border-border bg-card disabled:opacity-60 active:bg-muted type-button"
            >
              {saving ? (
                <span className="flex items-center justify-center">
                  <span className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                </span>
              ) : "Save"}
            </button>
            <StartButtons size="lg" disabled={saving} onStart={() => save(true)} />
          </div>
        )}
      </div>

      <AddBlockSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        value={draft}
        onChange={(patch) => setDraft((d) => patchBlock(d, patch))}
        onAdd={addBlock}
        clubs={clubs}
        aids={aids}
        onAddAid={addAid}
        forceScored={isTest}
        isTest={isTest}
      />

      <EditBlockSheet
        block={blocks.find((b) => b.key === openKey) ?? null}
        index={blocks.findIndex((b) => b.key === openKey)}
        copied={!!openKey && openKey === copiedKey}
        onClose={() => setOpenKey(null)}
        onChange={update}
        onRemove={remove}
        onDuplicate={duplicate}
        clubs={clubs}
        aids={aids}
        onAddAid={addAid}
        forceScored={isTest}
      />

      <NameStepSheet
        step={nameStep}
        initial={name}
        editing={!!editing}
        saving={saving}
        onClose={() => { if (!saving) setNameStep(null); }}
        onSave={finishSave}
      />

      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
        reason={isTest
          ? `Free accounts can build ${FREE_TEST_LIMIT} test. Go Pro to build as many as you want, or remove your test on the Test tab.`
          : `Free accounts can keep ${FREE_LIMIT} favorite. Go Pro to save as many as you want, or take the star off yours in My sessions.`}
        feature={isTest ? "Custom tests" : "Custom sessions"}
      />
    </div>
    </SimContext.Provider>
    </DialInContext.Provider>
  );
}

// ─── Range or Sim ─────────────────────────────────────────────────────────────

// Top of the builder. Range keeps Hit and Miss taps. Sim mode asks for carry
// and offline on scored full swing blocks and works out hit or miss. Not
// saved with the session: it's the last mode used, and can flip on any run.
function ModeSwitch({ sim, onChange }: { sim: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="mt-3" data-tour="sim-switch">
      <SimSwitch full sim={sim} onChange={onChange} />
      <p className="mt-1.5 px-1 text-[13px] text-muted-foreground">
        {sim
          ? "Scored full swing blocks ask for carry and offline from your sim. Hit or miss is worked out for you, and the end screen shows where your misses went. You can switch any time."
          : "Tap Hit or Miss on scored blocks. Switch to Sim any time you hit into a launch monitor."}
      </p>
    </div>
  );
}

// ─── Name ─────────────────────────────────────────────────────────────────────

// Shows the auto name until the golfer renames it. Clearing the field (or
// typing the auto name back) returns to the auto name.
function NameField({ value, auto, onChange }: { value: string; auto: string; onChange: (s: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const done = () => {
    const t = text.trim();
    onChange(t === auto ? "" : t);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        aria-label="Name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => { if (e.key === "Enter") done(); }}
        maxLength={80}
        className="mt-5 w-full bg-transparent border-0 border-b-2 border-primary outline-none font-display text-[30px] leading-tight pb-1"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => { setText(value || auto); setEditing(true); }}
      className="mt-5 flex w-full items-center gap-2 text-left"
    >
      <span className="min-w-0 truncate type-card">{value || auto}</span>
      <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Rename" />
    </button>
  );
}

// ─── Name your session ────────────────────────────────────────────────────────

// The last step of every save: the name is filled in (the auto name for a new
// session) and Save stays off while it's blank. When an edit changed the
// blocks it also asks once: Save as new (default) or Replace.
function NameStepSheet({
  step,
  initial,
  editing,
  saving,
  onClose,
  onSave,
}: {
  step: { andRun: boolean; changed: boolean; canSaveNew: boolean } | null;
  initial: string;
  editing: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (name: string, how: "new" | "replace") => void;
}) {
  const [text, setText] = useState(initial);
  useEffect(() => { if (step) setText(initial); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const blank = text.trim().length === 0;
  const ask = editing && !!step?.changed;
  const verb = step?.andRun ? "and start" : "";
  const primary = "h-14 w-full rounded-[14px] bg-primary text-primary-foreground type-button disabled:opacity-50 active:opacity-90";
  const secondary = "h-14 w-full rounded-[14px] border-2 border-border bg-background type-button disabled:opacity-50 active:bg-muted";
  const spinner = <span className="inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin align-middle" />;

  return (
    <Sheet open={!!step} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" overlayClassName="bg-black/40 backdrop-blur-[6px]" className="mx-auto max-w-[430px] rounded-t-[28px] border-0 px-4 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SheetTitle className="type-card">Name your session</SheetTitle>
        <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
          This is how it shows in My sessions. You can rename it any time.
        </SheetDescription>
        <input
          type="text"
          aria-label="Session name"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={80}
          autoFocus
          className="mt-4 h-14 w-full rounded-[14px] border-2 border-border bg-background px-4 text-[17px] font-semibold outline-none focus:border-primary"
        />
        {blank && <p className="mt-1.5 px-1 text-[13px] text-muted-foreground">Give it a name to save it.</p>}

        <div className="mt-4 space-y-2">
          {!ask ? (
            <button type="button" disabled={blank || saving} onClick={() => onSave(text, "new")} className={primary}>
              {saving ? spinner : `Save ${verb}`.trim()}
            </button>
          ) : step?.canSaveNew ? (
            <>
              <button type="button" disabled={blank || saving} onClick={() => onSave(text, "new")} className={primary}>
                {saving ? spinner : `Save as new ${verb}`.trim()}
              </button>
              <p className="px-1 text-[13px] text-muted-foreground">Keeps the original and its stats. The copy starts with a clean history.</p>
              <button type="button" disabled={blank || saving} onClick={() => onSave(text, "replace")} className={cn(secondary, "mt-2")}>
                {`Replace ${verb}`.trim()}
              </button>
              <p className="px-1 text-[13px] text-muted-foreground">Replacing keeps your past runs saved but starts a new best.</p>
            </>
          ) : (
            <>
              <p className="px-1 text-[13px] text-muted-foreground">
                Free accounts keep {FREE_LIMIT} favorite, so your changes replace this one. Go Pro to keep both.
              </p>
              <button type="button" disabled={blank || saving} onClick={() => onSave(text, "replace")} className={primary}>
                {saving ? spinner : `Replace ${verb}`.trim()}
              </button>
              <p className="px-1 text-[13px] text-muted-foreground">Replacing keeps your past runs saved but starts a new best.</p>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Add block sheet ──────────────────────────────────────────────────────────

function AddBlockSheet({
  open,
  onOpenChange,
  value,
  onChange,
  onAdd,
  clubs,
  aids,
  onAddAid,
  forceScored,
  isTest,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value: BlockValue;
  onChange: (patch: Partial<BlockValue>) => void;
  onAdd: (from: DOMRect | null) => void;
  clubs: ClubOption[];
  aids: string[];
  onAddAid: (name: string) => Promise<string | null>;
  forceScored: boolean;
  isTest: boolean;
}) {
  const addRef = useRef<HTMLButtonElement>(null);
  const balls = ballsOf(value);
  const ready = value.kind === "putt"
    ? true
    : value.kind === "chip"
      ? value.club !== ""
      : value.random
        ? true
        : value.club !== "";
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Still a bottom sheet, with the Start menu's soft dim, blur and card look. */}
      <SheetContent
        side="bottom"
        overlayClassName="bg-black/40 backdrop-blur-[6px]"
        className="mx-auto flex max-h-[92dvh] max-w-[430px] flex-col gap-0 rounded-t-[28px] border-0 p-0 shadow-[0_-18px_50px_-20px_rgba(0,0,0,0.45)]"
      >
        <div className="px-5 pt-5 pb-2">
          <SheetTitle className="type-card">Add a block</SheetTitle>
          <SheetDescription className="sr-only">Pick full swing, putting or chipping, then add the block to your {isTest ? "test" : "session"}.</SheetDescription>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">
          <BlockEditor value={value} onChange={onChange} clubs={clubs} aids={aids} onAddAid={onAddAid} forceScored={forceScored} />
        </div>
        <div className="border-t border-border px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            ref={addRef}
            type="button"
            disabled={!ready}
            onClick={() => onAdd(addRef.current?.getBoundingClientRect() ?? null)}
            className="type-button h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 disabled:opacity-40"
          >
            {ready ? `Add to ${isTest ? "test" : "session"} · ${ballsLabel(balls)}` : "Pick a club"}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Edit block sheet ─────────────────────────────────────────────────────────

// Tap an added block: every detail on its own row, like a settings list. Tap a
// row to change just that. Changes save as you go.
function EditBlockSheet({
  block,
  index,
  copied,
  onClose,
  onChange,
  onRemove,
  onDuplicate,
  clubs,
  aids,
  onAddAid,
  forceScored,
}: {
  block: BuilderBlock | null;
  index: number;
  copied: boolean; // just made with Add again
  onClose: () => void;
  onChange: (key: string, patch: Partial<BlockValue>) => void;
  onRemove: (key: string) => void;
  onDuplicate: (key: string) => void;
  clubs: ClubOption[];
  aids: string[];
  onAddAid: (name: string) => Promise<string | null>;
  forceScored: boolean;
}) {
  // Keeps the last block on screen while the sheet slides away.
  const [last, setLast] = useState<{ block: BuilderBlock; index: number } | null>(null);
  useEffect(() => { if (block) setLast({ block, index }); }, [block, index]);
  const shown = block ? { block, index } : last;

  return (
    <Sheet open={!!block} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="bottom"
        overlayClassName="bg-black/40 backdrop-blur-[6px]"
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="mx-auto flex max-h-[92dvh] max-w-[430px] flex-col gap-0 rounded-t-[28px] border-0 p-0 shadow-[0_-18px_50px_-20px_rgba(0,0,0,0.45)]"
      >
        {shown && (
          <>
            <div className="px-5 pt-5 pb-3">
              <SheetTitle className="type-card">Block {shown.index + 1}</SheetTitle>
              <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
                {copied ? "Copy added. Change what's different." : "Tap a detail to change it."}
              </SheetDescription>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-5">
              <BlockRows
                key={shown.block.key}
                value={shown.block}
                onChange={(patch) => onChange(shown.block.key, patch)}
                startOpen={copied}
                clubs={clubs}
                aids={aids}
                onAddAid={onAddAid}
                forceScored={forceScored}
              />
              <button
                type="button"
                onClick={() => onDuplicate(shown.block.key)}
                className="type-button mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-background text-primary active:bg-muted"
              >
                <Copy className="h-4 w-4" /> Add again
              </button>
              <button
                type="button"
                onClick={() => onRemove(shown.block.key)}
                className="type-button mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] text-destructive active:bg-muted"
              >
                <Trash2 className="h-4 w-4" /> Delete block
              </button>
            </div>
            <div className="border-t border-border px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onClose}
                className="type-button h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90"
              >
                Done
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

type RowKey = "club" | "yardage" | "distance" | "break" | "lie" | "sets" | "mode" | "range" | "balls" | "scoring" | "aim" | "more";

function BlockRows({
  value,
  onChange,
  startOpen,
  clubs,
  aids,
  onAddAid,
  forceScored,
}: {
  value: BlockValue;
  onChange: (patch: Partial<BlockValue>) => void;
  startOpen: boolean;
  clubs: ClubOption[];
  aids: string[];
  onAddAid: (name: string) => Promise<string | null>;
  forceScored: boolean;
}) {
  const [, roundYds] = useYardRounding();
  const [openRow, setOpenRow] = useState<RowKey | null>(
    !startOpen ? null : value.kind === "putt" ? "distance" : isRandom(value) ? "range" : "club",
  );
  const scored = value.scored || forceScored;
  const oneShot = scored && value.oneShot && !isRandom(value);
  const fairway = value.kind === "full" && value.aim === "fairway";
  const target = hasTarget(value, clubs);
  const options = value.kind === "chip" ? chipOptions(value, clubs) : optionsFor(value, clubs);

  const drill = namedDrillOf(value);
  const rows: { key: RowKey; label: string; now: string; body: React.ReactNode }[] = [];
  if (value.kind === "chip" || (value.kind === "full" && !value.random)) {
    rows.push({
      key: "club",
      label: "Club",
      now: value.club || ANY_CLUB,
      body: (
        <ClubGrid
          options={options}
          club={value.club}
          onPick={(club) => { onChange(clubPatch(value.kind, club, clubs)); setOpenRow(null); }}
        />
      ),
    });
  }
  if (target) {
    rows.push({
      key: "yardage",
      label: "Yardage",
      now: value.yards ? `${roundYds(value.yards)} yds` : "Not set",
      body: <TargetFor value={value} onChange={onChange} clubs={clubs} />,
    });
  }
  if (value.kind !== "full") {
    rows.push({
      key: "distance",
      label: "Distance",
      now: drill?.ladder ? `1 to ${drill.ladder} ft` : `${value.dist} ${distUnit(value.kind)}`,
      body: <ShortDistance kind={value.kind} dist={value.dist} onChange={onChange} />,
    });
  }
  if (value.kind === "putt") {
    rows.push({
      key: "break",
      label: "Break",
      now: BREAKS.find((b) => b.value === value.brk)?.label ?? "",
      body: <BreakField value={value} onChange={(patch) => { onChange(patch); setOpenRow(null); }} />,
    });
  }
  if (value.kind === "chip") {
    rows.push({
      key: "lie",
      label: "Lie",
      now: lieLabel(value.lie) ?? "Any",
      body: <LieField value={value} onChange={(patch) => { onChange(patch); setOpenRow(null); }} />,
    });
  }
  if (isRandom(value)) {
    const random = {
      value,
      onMode: (rmode: "yardage" | "mix") => onChange({ rmode }),
      onRange: (rmin: number, rmax: number) => onChange({ rmin, rmax }),
      clubs,
    };
    rows.push(
      { key: "mode", label: "Random", now: value.rmode === "mix" ? "Club and yardage" : "Yardage only", body: <RandomFields {...random} part="mode" /> },
      {
        key: "range",
        label: "Range",
        now: `${Math.min(value.rmin, value.rmax)} to ${Math.max(value.rmin, value.rmax)} yds`,
        body: <RandomFields {...random} part="range" />,
      },
    );
  }
  if (!oneShot) {
    rows.push({ key: "balls", label: "Balls", now: String(value.balls), body: <BallsField value={value} onChange={onChange} /> });
  }
  if (value.kind !== "full" && !oneShot && !(scored && isStreak(value))) {
    rows.push({ key: "sets", label: "Sets", now: value.setSize ? `${value.setSize} at a time` : "None", body: <SetsField value={value} onChange={onChange} /> });
  }
  rows.push({
    key: "scoring",
    label: "Scoring",
    now: !scored ? "Off" : oneShot ? "One shot" : isStreak(value) ? "In a row" : drill?.ladder ? `Pass ${ladderNeed(value, drill.ladder)} of ${drill.ladder}` : `Pass ${needFor(value)} of ${value.balls}`,
    body: (
      // On a test there's no switch above, so the first field drops its line.
      <div className={cn(forceScored && "[&>div>:first-child]:mt-0 [&>div>:first-child]:border-t-0 [&>div>:first-child]:pt-0")}>
        <ScoreSwitch value={value} onChange={onChange} forceScored={forceScored} />
        {scored && !isStreak(value) && <ScoreFields value={value} onChange={onChange} />}
      </div>
    ),
  });
  if (scored) {
    rows.push({
      key: "aim",
      label: value.kind !== "full" ? "Counts as a hit" : fairway ? "Fairway" : "Target circle",
      now: value.kind === "putt"
        ? drill?.gate ? "Through the gate" : value.streak ? `${value.balls} in a row` : value.lag ? `Inside ${LAG_CIRCLE_FT} ft` : "Holed"
        : value.kind === "chip"
          ? value.updown ? "Up and down" : `Inside ${value.chipCircle} ft`
          : fairway
            ? `${value.fw ?? DEFAULT_FAIRWAY} yds wide`
            : value.radius ? `${value.radius} yds` : "None",
      body: value.kind === "full"
        ? <AimFields value={value} onChange={onChange} yards={target ? value.yards : undefined} />
        : <ShortScoreFields value={value} onChange={onChange} />,
    });
  }
  rows.push({
    key: "more",
    label: "Cue and tip",
    now: value.focus || (value.tip || value.aid || value.target ? "Added" : "None"),
    body: <MoreFields value={value} onChange={onChange} aids={aids} onAddAid={onAddAid} scored={scored} alwaysOpen />,
  });

  return (
    <HideLabelsContext.Provider value={true}>
      <div className={cn(CARD_SURFACE, "overflow-hidden")}>
        {rows.map((r, i) => (
          <EditRow
            key={r.key}
            label={r.label}
            now={r.now}
            first={i === 0}
            open={openRow === r.key}
            onToggle={() => setOpenRow((k) => (k === r.key ? null : r.key))}
          >
            {r.body}
          </EditRow>
        ))}
      </div>
    </HideLabelsContext.Provider>
  );
}

function EditRow({ label, now, first, open, onToggle, children }: {
  label: string; now: string; first: boolean; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  return (
    <div ref={ref} className={cn(!first && "border-t border-border")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted"
      >
        <span className="shrink-0 type-item">{label}</span>
        <span className={cn("min-w-0 flex-1 truncate text-right text-[15px] tabular-nums", open ? "font-semibold text-primary" : "text-muted-foreground")}>{now}</span>
        <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")} />
      </button>
      {open && <div className="px-4 pt-1 pb-4 animate-in fade-in duration-200">{children}</div>}
    </div>
  );
}

// ─── Block list (drag the handle to reorder) ─────────────────────────────────

const LIST_GAP = 8; // px between cards

interface Drag { key: string; from: number; to: number; dy: number; settling: boolean }

function BlockList({
  blocks,
  newestKey,
  onOpen,
  onChange,
  onRemove,
  onMove,
  forceScored,
}: {
  blocks: BuilderBlock[];
  newestKey: string | null;
  onOpen: (key: string) => void;
  onChange: (key: string, patch: Partial<BlockValue>) => void;
  onRemove: (key: string) => void;
  onMove: (from: number, to: number) => void;
  forceScored: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Where the drag began: finger and card centers in page coordinates, so the
  // page can scroll under a long drag.
  const start = useRef<{ key: string; from: number; pageY: number; clientY: number; centers: number[]; raf: number } | null>(null);
  const settle = useRef(0);

  useEffect(() => () => {
    if (start.current) cancelAnimationFrame(start.current.raf);
    window.clearTimeout(settle.current);
  }, []);

  const place = (): number => {
    const s = start.current;
    if (!s) return 0;
    const dy = s.clientY + window.scrollY - s.pageY;
    const center = s.centers[s.from] + dy;
    let to = 0;
    s.centers.forEach((c, i) => { if (Math.abs(c - center) < Math.abs(s.centers[to] - center)) to = i; });
    setDrag({ key: s.key, from: s.from, to, dy, settling: false });
    return to;
  };

  // Near the top bar or the footer the page scrolls along with the drag.
  const autoScroll = () => {
    const s = start.current;
    if (!s) return;
    const top = 130, bottom = window.innerHeight - 190;
    const list = listRef.current?.getBoundingClientRect();
    if (list && s.clientY < top && list.top < top) {
      window.scrollBy(0, -8);
      place();
    } else if (list && s.clientY > bottom && list.bottom > bottom) {
      window.scrollBy(0, 8);
      place();
    }
    s.raf = requestAnimationFrame(autoScroll);
  };

  const onGripDown = (e: React.PointerEvent<HTMLButtonElement>, key: string, from: number) => {
    if (drag || start.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    const rects = Array.from(listRef.current?.children ?? []).map((el) => el.getBoundingClientRect());
    if (!rects[from]) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = {
      key, from,
      pageY: e.clientY + window.scrollY,
      clientY: e.clientY,
      centers: rects.map((r) => r.top + r.height / 2 + window.scrollY),
      raf: requestAnimationFrame(autoScroll),
    };
    place();
  };

  const onGripMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    start.current.clientY = e.clientY;
    place();
  };

  // Letting go slides the card into its slot, then the new order is kept.
  const onGripUp = (cancelled: boolean) => {
    const s = start.current;
    if (!s) return;
    cancelAnimationFrame(s.raf);
    const to = cancelled ? s.from : place();
    start.current = null;
    setDrag({ key: s.key, from: s.from, to, dy: s.centers[to] - s.centers[s.from], settling: true });
    settle.current = window.setTimeout(() => {
      setDrag(null);
      onMove(s.from, to);
    }, 160);
  };

  const slot = (i: number): React.CSSProperties | undefined => {
    if (!drag) return undefined;
    if (i === drag.from) {
      return {
        transform: `translateY(${drag.dy}px)`,
        transition: drag.settling ? "transform 150ms ease-out" : "none",
        position: "relative",
        zIndex: 5,
      };
    }
    const h = (listRef.current?.children[drag.from] as HTMLElement | undefined)?.offsetHeight ?? 0;
    const shift = i > drag.from && i <= drag.to ? -(h + LIST_GAP) : i < drag.from && i >= drag.to ? h + LIST_GAP : 0;
    return { transform: `translateY(${shift}px)`, transition: "transform 180ms ease-out" };
  };

  return (
    <div ref={listRef} className="flex flex-col" style={{ gap: LIST_GAP }}>
      {blocks.map((b, i) => (
        // The slide lives on this wrapper: the drop in animation owns the card's own transform.
        <div key={b.key} style={slot(i)} className={cn("rounded-[14px]", drag?.key === b.key && "shadow-[0_14px_30px_-12px_rgba(0,0,0,0.35)]")}>
          <BlockCard
            index={i}
            block={b}
            isNew={b.key === newestKey}
            onOpen={() => onOpen(b.key)}
            onChange={(patch) => onChange(b.key, patch)}
            onRemove={() => onRemove(b.key)}
            forceScored={forceScored}
            grip={blocks.length > 1 && (
              <button
                type="button"
                aria-label={`Reorder block ${i + 1}. Drag, or use the up and down arrow keys.`}
                // Dragging must never start the card's swipe to remove.
                onTouchStart={(e) => e.stopPropagation()}
                onPointerDown={(e) => onGripDown(e, b.key, i)}
                onPointerMove={onGripMove}
                onPointerUp={() => onGripUp(false)}
                onPointerCancel={() => onGripUp(true)}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  onMove(i, i + (e.key === "ArrowUp" ? -1 : 1));
                }}
                style={{ touchAction: "none", WebkitTouchCallout: "none" }}
                className="-mr-1.5 flex h-10 w-9 shrink-0 cursor-grab select-none items-center justify-center text-muted-foreground active:cursor-grabbing"
              >
                <GripVertical className="h-5 w-5" />
              </button>
            )}
          />
        </div>
      ))}
    </div>
  );
}

// ─── Block card (slim row, tap to edit) ──────────────────────────────────────

const SWIPE_DELETE = 96; // px

function BlockCard({
  index,
  block,
  isNew,
  onOpen,
  onChange,
  onRemove,
  forceScored,
  grip,
}: {
  index: number;
  block: BuilderBlock;
  isNew: boolean;
  onOpen: () => void;
  onChange: (patch: Partial<BlockValue>) => void;
  onRemove: () => void;
  forceScored: boolean;
  grip: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  const [settling, setSettling] = useState(false);
  const touch = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const moved = useRef(false);
  const scored = block.scored || forceScored;
  const [, roundYds] = useYardRounding();
  const simMode = useContext(SimContext);

  useEffect(() => {
    if (isNew) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [isNew]);

  // Swipe left to remove. Vertical drags scroll the page as usual.
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, horizontal: null };
    moved.current = false;
    setSettling(false);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const s = touch.current;
    if (!s) return;
    const t = e.touches[0];
    const ddx = t.clientX - s.x, ddy = t.clientY - s.y;
    if (s.horizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) {
      s.horizontal = Math.abs(ddx) > Math.abs(ddy);
    }
    if (s.horizontal) {
      moved.current = true;
      setDx(Math.min(0, ddx));
    }
  };
  const onTouchEnd = () => {
    const s = touch.current;
    touch.current = null;
    if (!s?.horizontal) return;
    setSettling(true);
    if (dx < -SWIPE_DELETE) {
      setDx(-(ref.current?.offsetWidth ?? 400));
      window.setTimeout(onRemove, 180);
    } else {
      setDx(0);
    }
  };

  const tap = () => {
    if (moved.current) { moved.current = false; return; }
    onOpen();
  };

  return (
    <div ref={ref} className={cn("relative overflow-hidden rounded-[14px]", isNew && "rr-drop-in")}>
      {/* Revealed while swiping */}
      <div className="absolute inset-0 flex items-center justify-end gap-1.5 bg-destructive pr-5 text-[15px] font-bold text-white">
        <Trash2 className="h-4 w-4" /> Remove
      </div>
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{ transform: `translateX(${dx}px)`, transition: settling ? "transform 180ms ease-out" : undefined, touchAction: "pan-y" }}
        className="relative rounded-[14px] border border-border bg-card"
      >
        <div className="flex items-center gap-2 px-3 py-2.5">
          <button type="button" onClick={tap} aria-haspopup="dialog" className="flex min-w-0 flex-1 items-center gap-2.5 py-1 text-left">
            <span className="w-5 shrink-0 text-center font-stats text-[17px] text-muted-foreground">{index + 1}</span>
            {block.kind !== "full" ? (
              <span className="min-w-0">
                <span className={cn("block type-item", namedDrillOf(block) ? "leading-snug" : "truncate")}>{namedDrillOf(block)?.name ?? (block.kind === "putt" ? "Putt" : block.club || ANY_CLUB)}</span>
                <span className="block leading-snug text-[13px] font-semibold tabular-nums text-muted-foreground">
                  {shortTag({ kind: block.kind, dist: block.dist, ...(block.kind === "putt" ? { brk: block.brk } : { lie: block.lie }), ...(namedDrillOf(block) ?? {}) })}
                </span>
              </span>
            ) : block.random ? (
              <>
                <Shuffle className="h-4 w-4 shrink-0 text-primary" aria-label="Random" />
                <span className="truncate type-item">{block.rmode === "mix" ? "Club and yardage" : "Random"}</span>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted-foreground">
                  {Math.min(block.rmin, block.rmax)} to {Math.max(block.rmin, block.rmax)}
                </span>
              </>
            ) : (
              <span className="truncate type-item">{wedgePickOf(block) ? "Wedge" : block.club || ANY_CLUB}</span>
            )}
            {block.kind === "full" && !block.random && block.yards && block.club !== ANY_CLUB && (
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted-foreground">{roundYds(block.yards)} yds</span>
            )}
            {scored && <Target className="h-4 w-4 shrink-0 text-gold" aria-label="Scored" />}
            {scored && simMode && block.kind === "full" && (
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-primary type-chip">Sim</span>
            )}
          </button>
          {block.oneShot && scored && !isRandom(block) ? (
            <span className="shrink-0 rounded-full bg-gold-bg px-2.5 py-1 text-[13px] font-bold text-gold">1 shot</span>
          ) : (
            <MiniStepper value={block.balls} onChange={(n) => onChange(ballsPatch(block, n))} />
          )}
          {grip}
        </div>
      </div>
    </div>
  );
}

// Changing the ball count moves a scored block's pass mark to 70% of the new count.
function ballsPatch(b: BlockValue, balls: number): Partial<BlockValue> {
  const n = clampBalls(balls);
  return b.scored ? { balls: n, need: defaultNeed(n) } : { balls: n };
}

// ─── Steppers and chips ───────────────────────────────────────────────────────

function MiniStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex shrink-0 items-center rounded-full border border-border bg-background">
      <button type="button" aria-label="Fewer balls" onClick={() => onChange(value - 1)} className="h-8 w-8 flex items-center justify-center active:bg-muted rounded-l-full">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[2.2rem] text-center text-[15px] font-bold tabular-nums">{value}</span>
      <button type="button" aria-label="More balls" onClick={() => onChange(value + 1)} className="h-8 w-8 flex items-center justify-center active:bg-muted rounded-r-full">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function BigStepper({ value, onChange, label, max = 200, step = 1 }: { value: number; onChange: (n: number) => void; label: string; max?: number; step?: number }) {
  const set = (n: number) => onChange(Math.max(1, Math.min(max, Math.round(n) || 1)));
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Fewer ${label}`}
        onClick={() => set(value - step)}
        className="h-11 w-11 rounded-full border border-border bg-background flex items-center justify-center active:bg-muted"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => set(parseInt(e.target.value, 10))}
        className="h-11 w-14 bg-transparent text-center font-stats text-[30px] outline-none tabular-nums"
      />
      <button
        type="button"
        aria-label={`More ${label}`}
        onClick={() => set(value + step)}
        className="h-11 w-11 rounded-full border border-border bg-background flex items-center justify-center active:bg-muted"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function Chip({ active, onClick, children, label, className }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className={cn(
        "h-9 min-w-[44px] shrink-0 rounded-full border px-3 type-chip tabular-nums transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground active:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  if (useContext(HideLabelsContext)) return null;
  return <p className="mt-4 mb-2 text-muted-foreground type-label">{children}</p>;
}

// ─── Fields shared by the Add block sheet and the edit sheet ─────────────────

// The bag's clubs, plus the block's own club if it has left the bag.
function optionsFor(value: BlockValue, clubs: ClubOption[]): ClubOption[] {
  return clubs.some((c) => c.name === value.club) || !value.club || value.club === ANY_CLUB
    ? clubs
    : [{ name: value.club, short: value.club }, ...clubs];
}

// Chipping: any club but driver, woods and putter.
function chipOptions(value: BlockValue, clubs: ClubOption[]): ClubOption[] {
  return optionsFor(value, clubs).filter((c) => !c.noTarget && c.group !== "driver" && c.group !== "woods");
}

// Picking a club for a full swing fills the target with its saved carry
// (nothing saved: empty, ask for one).
function clubPatch(kind: BlockKind, club: string, clubs: ClubOption[]): Partial<BlockValue> {
  const opt = clubs.find((c) => c.name === club);
  return kind === "full" ? { club, group: opt?.group, yards: opt?.carry } : { club, group: opt?.group };
}

function hasTarget(value: BlockValue, clubs: ClubOption[]): boolean {
  return value.kind === "full" && !value.random && !!value.club && value.club !== ANY_CLUB
    && !clubs.find((c) => c.name === value.club)?.noTarget;
}

function ClubGrid({ options, club, onPick }: { options: ClubOption[]; club: string; onPick: (club: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {[...options, { name: ANY_CLUB, short: "Any" }].map((c) => (
        <button
          key={c.name}
          type="button"
          onClick={() => onPick(c.name)}
          aria-pressed={club === c.name}
          aria-label={c.name}
          className={cn(
            "h-12 truncate rounded-[12px] border px-1 text-[15px] font-bold transition-colors",
            club === c.name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background active:bg-muted",
          )}
        >
          {c.short}
        </button>
      ))}
    </div>
  );
}

function TargetFor({ value, onChange, clubs }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void; clubs: ClubOption[] }) {
  const opt = clubs.find((c) => c.name === value.club);
  return (
    <TargetField
      yards={value.yards}
      carry={opt?.carry}
      typical={opt?.typical}
      club={value.club}
      onChange={(yards) => onChange({ yards })}
    />
  );
}

function BallsField({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  return (
    <>
      <Label>{isRandom(value) ? "Balls (one target each)" : "Balls"}</Label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BigStepper value={value.balls} onChange={(n) => onChange(ballsPatch(value, n))} label="balls" />
        <div className="flex gap-1.5">
          {BALL_CHIPS.map((n) => (
            <Chip key={n} active={value.balls === n} onClick={() => onChange(ballsPatch(value, n))}>{n}</Chip>
          ))}
        </div>
      </div>
    </>
  );
}

function ScoreSwitch({ value, onChange, forceScored }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void; forceScored: boolean }) {
  if (forceScored) return null; // tests: scoring is always on
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block type-item">Score this block</span>
        <span className="block text-[13px] text-muted-foreground">
          {value.kind !== "full" && value.setSize && !isStreak(value) ? "Count the good ones after each set."
            : value.kind === "putt" ? "Tap Made or Miss on each putt." : "Tap Hit or Miss on each ball."}
        </span>
      </span>
      <Switch
        checked={value.scored}
        onCheckedChange={(on) =>
          onChange(on ? { scored: true, need: defaultNeed(value.balls), radius: value.radius ?? DEFAULT_RADIUS } : { scored: false })
        }
        aria-label="Score this block"
      />
    </label>
  );
}

// ─── Block editor (Add block sheet) ──────────────────────────────────────────

function BlockEditor({
  value,
  onChange,
  clubs,
  aids,
  onAddAid,
  forceScored = false,
}: {
  value: BlockValue;
  onChange: (patch: Partial<BlockValue>) => void;
  clubs: ClubOption[];
  aids: string[];
  onAddAid: (name: string) => Promise<string | null>;
  forceScored?: boolean; // tests: scoring is always on, so the switch is hidden
}) {
  const scored = value.scored || forceScored;
  const showTarget = hasTarget(value, clubs);
  const chipClubs = chipOptions(value, clubs);
  const setRandom = (on: boolean) => onChange(on ? { random: true, oneShot: false } : { random: false });

  const setKind = (kind: BlockKind) => {
    if (kind === value.kind) return;
    if (kind === "putt") onChange({ kind, dist: DEFAULT_PUTT_FT, random: false });
    else if (kind === "chip") {
      const keep = chipClubs.some((c) => c.name === value.club) ? value.club : "";
      const opt = clubs.find((c) => c.name === keep);
      onChange({ kind, dist: DEFAULT_CHIP_YDS, random: false, club: keep, group: opt?.group });
    } else {
      const opt = clubs.find((c) => c.name === value.club);
      onChange({ kind, ...(opt && !opt.noTarget ? { yards: opt.carry } : { club: "", yards: undefined }) });
    }
  };

  return (
    <div>
      {/* Full swing, putting or chipping */}
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Kind of block">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            role="tab"
            aria-selected={value.kind === k.value}
            onClick={() => setKind(k.value)}
            className={cn(
              "h-9 rounded-full type-chip transition-colors",
              value.kind === k.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      {value.kind === "putt" ? (
        <PuttFields value={value} onChange={onChange} />
      ) : value.kind === "chip" ? (
        <ChipFields value={value} onChange={onChange} clubs={chipClubs} />
      ) : (
      <>
      {/* Block type */}
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Block type">
        {([false, true] as const).map((r) => (
          <button
            key={String(r)}
            type="button"
            role="tab"
            aria-selected={value.random === r}
            onClick={() => setRandom(r)}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-full type-chip transition-colors",
              value.random === r ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            {r ? <><Shuffle className="h-3.5 w-3.5" /> Random</> : "Standard"}
          </button>
        ))}
      </div>

      {value.random ? (
        <RandomFields
          value={value}
          onMode={(rmode) => onChange({ rmode })}
          onRange={(rmin, rmax) => onChange({ rmin, rmax })}
          clubs={clubs}
        />
      ) : (
      <>
      {/* Club */}
      <Label>Club</Label>
      <ClubGrid options={optionsFor(value, clubs)} club={value.club} onPick={(club) => onChange(clubPatch("full", club, clubs))} />

      {/* Target yardage */}
      {showTarget && <TargetFor value={value} onChange={onChange} clubs={clubs} />}
      </>
      )}
      </>
      )}

      {/* Balls */}
      {!(scored && value.oneShot && !isRandom(value)) && <BallsField value={value} onChange={onChange} />}
      {value.kind !== "full" && !(scored && (value.oneShot || isStreak(value))) && (
        <><Label>Sets</Label><SetsField value={value} onChange={onChange} /></>
      )}

      {/* Score this block */}
      <div className="mt-4 rounded-[14px] border border-border bg-background px-3.5 py-3">
        {forceScored && <p className="type-item">Scoring</p>}
        <ScoreSwitch value={value} onChange={onChange} forceScored={forceScored} />
        {scored && (
          <>
            {!isStreak(value) && <ScoreFields value={value} onChange={onChange} />}
            <div className="mt-3 border-t border-border pt-3">
              {value.kind === "full"
                ? <AimFields value={value} onChange={onChange} yards={showTarget ? value.yards : undefined} />
                : <ShortScoreFields value={value} onChange={onChange} />}
            </div>
          </>
        )}
      </div>

      <MoreFields value={value} onChange={onChange} aids={aids} onAddAid={onAddAid} scored={scored} />
    </div>
  );
}

// ─── Putting and chipping fields ─────────────────────────────────────────────

function DistanceField({ value, onChange, unit, chips, label }: {
  value: number; onChange: (n: number) => void; unit: string; chips: number[]; label: string;
}) {
  return (
    <>
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <BigStepper value={value} onChange={onChange} label={label.toLowerCase()} max={200} />
          <span className="text-[15px] font-normal text-muted-foreground">{unit}</span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {chips.map((n) => (
            <Chip key={n} active={value === n} onClick={() => onChange(n)}>{n}</Chip>
          ))}
        </div>
      </div>
    </>
  );
}

function ShortDistance({ kind, dist, onChange }: { kind: "putt" | "chip"; dist: number; onChange: (patch: Partial<BlockValue>) => void }) {
  return (
    <DistanceField
      label="Distance"
      unit={distUnit(kind)}
      value={dist}
      chips={kind === "putt" ? PUTT_CHIPS_FT : CHIP_CHIPS_YDS}
      onChange={(n) => onChange({ dist: clampShort(kind, n) })}
    />
  );
}

function BreakField({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {BREAKS.map((b) => (
        <Chip key={b.value} active={value.brk === b.value} onClick={() => onChange({ brk: b.value })} className="w-full px-1">
          {b.label}
        </Chip>
      ))}
    </div>
  );
}

// Where the chip is played from. Tapping the one picked goes back to any lie.
function LieField({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {LIES.map((l) => (
        <Chip key={l.value} active={value.lie === l.value} onClick={() => onChange({ lie: value.lie === l.value ? undefined : l.value })} className="w-full px-1">
          {l.label}
        </Chip>
      ))}
    </div>
  );
}

// Balls hit before going to get them. With a set size, the runner asks for one
// score per set instead of one per ball.
const SET_SIZES = [3, 5, 10];
function SetsField({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  const sizes = value.setSize && !SET_SIZES.includes(value.setSize) ? [...SET_SIZES, value.setSize].sort((a, b) => a - b) : SET_SIZES;
  const n = setsOf({ balls: value.balls, setSize: value.setSize, short: { kind: "putt", dist: 1 } }).length;
  return (
    <>
      <div className="flex gap-1.5">
        <Chip active={!value.setSize} onClick={() => onChange({ setSize: 0 })}>None</Chip>
        {sizes.map((s) => (
          <Chip key={s} active={value.setSize === s} onClick={() => onChange({ setSize: s })} label={`Sets of ${s}`}>{s}</Chip>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground">
        {n ? `${n} ${n === 1 ? "set" : "sets"}, scored once per set.` : "Pick how many balls you hit before you go get them."}
      </p>
    </>
  );
}

function PuttFields({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  return (
    <div className="animate-in fade-in duration-200">
      <ShortDistance kind="putt" dist={value.dist} onChange={onChange} />
      <Label>Break</Label>
      <BreakField value={value} onChange={onChange} />
    </div>
  );
}

function ChipFields({ value, onChange, clubs }: {
  value: BlockValue; onChange: (patch: Partial<BlockValue>) => void; clubs: ClubOption[];
}) {
  return (
    <div className="animate-in fade-in duration-200">
      <Label>Club</Label>
      <ClubGrid options={clubs} club={value.club} onPick={(club) => onChange(clubPatch("chip", club, clubs))} />
      <ShortDistance kind="chip" dist={value.dist} onChange={onChange} />
      <Label>Lie</Label>
      <LieField value={value} onChange={onChange} />
    </div>
  );
}

// Putting: holed or inside 3 ft. Chipping: a circle in feet, or up and down.
function ShortScoreFields({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  const hideTitle = useContext(HideLabelsContext);
  const opts = value.kind === "putt"
    ? [
        { key: "make", label: "Holed", active: !value.lag && !value.streak, patch: { lag: false, streak: false } },
        { key: "lag", label: `Inside ${LAG_CIRCLE_FT} ft`, active: value.lag && !value.streak, patch: { lag: true, streak: false } },
        { key: "streak", label: "In a row", active: value.streak, patch: { lag: false, streak: true, oneShot: false } },
      ]
    : [
        ...CHIP_CIRCLES_FT.map((ft) => ({
          key: String(ft), label: `${ft} ft`, active: !value.updown && value.chipCircle === ft, patch: { updown: false, chipCircle: ft },
        })),
        { key: "updown", label: "Up and down", active: value.updown, patch: { updown: true } },
      ];
  const note = value.kind === "putt"
    ? value.streak ? `Hole ${value.balls} in a row. A miss starts it over.` : value.lag ? `Hit = finishes inside ${LAG_CIRCLE_FT} ft. Good for lag putts.` : "Hit = the putt drops."
    : value.updown ? "Hit = chip and one putt. Play each ball out." : `Hit = finishes inside ${value.chipCircle} ft.`;
  return (
    <div className="animate-in fade-in duration-200">
      {!hideTitle && <p className="mb-2 type-item">Counts as a hit</p>}
      <div className="mb-2.5">
        <ShortTarget radius={value.kind === "putt" ? (value.lag && !value.streak ? LAG_CIRCLE_FT : undefined) : value.updown ? undefined : value.chipCircle} />
      </div>
      <div className={cn("grid gap-1.5", value.kind === "putt" ? "grid-cols-3" : "grid-cols-4")}>
        {opts.map((o) => (
          <Chip key={o.key} active={o.active} onClick={() => onChange(o.patch)} className="w-full px-1">{o.label}</Chip>
        ))}
      </div>
      <p className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">{note}</p>
    </div>
  );
}

// ─── Random block: mode, range, club ─────────────────────────────────────────

function RandomFields({
  value,
  onMode,
  onRange,
  clubs,
  part,
}: {
  value: BlockValue;
  onMode: (m: "yardage" | "mix") => void;
  onRange: (min: number, max: number) => void;
  clubs: ClubOption[];
  part?: "mode" | "range"; // the edit sheet shows one half per row
}) {
  const min = Math.min(value.rmin, value.rmax);
  const max = Math.max(value.rmin, value.rmax);
  const preset = RANDOM_PRESETS.find((p) => p.min === min && p.max === max);
  const [custom, setCustom] = useState(!preset);
  const openDialIn = useContext(DialInContext);
  const mix = value.rmode === "mix";
  // No saved carries at all: Club and yardage runs on standard estimates.
  const estimated = mix && !clubs.some((c) => c.carry);
  const mixList = mix ? mixFor(value, clubs) : [];
  const shortOf = (name: string) => clubs.find((c) => c.name === name)?.short ?? name;
  return (
    <div className="animate-in fade-in duration-200">
      {part !== "range" && <>
      <Label>Mode</Label>
      <div className="grid grid-cols-2 gap-1.5">
        {([
          { m: "yardage", title: "Yardage only", sub: "A number. You pick the club." },
          { m: "mix", title: "Club and yardage", sub: "A club and a number. Hit that shot." },
        ] as const).map(({ m, title, sub }) => (
          <button
            key={m}
            type="button"
            onClick={() => onMode(m)}
            aria-pressed={value.rmode === m}
            className={cn(
              "rounded-[12px] border px-3 py-2.5 text-left transition-colors",
              value.rmode === m ? "border-primary bg-primary/5" : "border-border bg-background active:bg-muted",
            )}
          >
            <span className={cn("block type-item", value.rmode === m && "text-primary")}>{title}</span>
            <span className="block text-[13px] leading-snug text-muted-foreground">{sub}</span>
          </button>
        ))}
      </div>
      {estimated && (
        <button type="button" onClick={openDialIn} className="mt-2 block w-full text-center text-[13px] leading-snug text-muted-foreground active:text-foreground">
          Using estimated yardages. <span className="font-semibold text-primary">Dial in yours</span> for a better fit.
        </button>
      )}

      </>}
      {part !== "mode" && <>
      <Label>Range</Label>
      <div className="grid grid-cols-3 gap-1.5">
        {RANDOM_PRESETS.map((p) => (
          <Chip
            key={`${p.min}-${p.max}`}
            active={!custom && preset === p}
            onClick={() => { setCustom(false); onRange(p.min, p.max); }}
            className="w-full px-1"
          >
            {p.min} to {p.max}
          </Chip>
        ))}
        <Chip active={custom || !preset} onClick={() => setCustom(true)} className="w-full px-1">Custom</Chip>
      </div>

      {(custom || !preset) && (
        <div className="mt-2.5 flex items-center justify-center gap-2">
          <YardsInput label="Shortest target" value={min} onCommit={(n) => onRange(n, max)} />
          <span className="text-[15px] font-normal text-muted-foreground">to</span>
          <YardsInput label="Longest target" value={max} onCommit={(n) => onRange(min, n)} />
          <span className="text-[15px] font-normal text-muted-foreground">yds</span>
        </div>
      )}
      <p className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">
        Every ball gets {mix ? "a club and " : ""}a new target between <span className="text-foreground">{min}</span> and <span className="text-foreground">{max}</span> yds.
      </p>
      {mixList.length > 0 && (
        <p className="mt-1 text-center text-[13px] leading-snug text-muted-foreground">
          Clubs: {mixList.map((c) => shortOf(c.name)).join(", ")}
        </p>
      )}
      </>}
    </div>
  );
}

// Typed yards, kept as text while typing and checked on blur.
function YardsInput({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isFinite(n)) onCommit(Math.max(RANDOM_MIN_YARDS, Math.min(RANDOM_MAX_YARDS, n)));
    else setText(String(value));
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="h-12 w-[5rem] rounded-[14px] border border-border bg-background text-center font-stats text-[26px] tabular-nums outline-none focus:border-primary"
    />
  );
}

// ─── Target yardage ──────────────────────────────────────────────────────────

// Every block with a club gets a target: the club's saved carry, changed with
// - / + by 5 or typed. No saved carry: empty, asking for a number.
function TargetField({
  yards,
  carry,
  typical,
  club,
  onChange,
}: {
  yards?: number;
  carry?: number;
  typical?: number;
  club: string;
  onChange: (yards: number | undefined) => void;
}) {
  const clamp = (n: number) => Math.max(5, Math.min(MAX_TARGET_YARDS, Math.round(n)));
  const step = (d: number) => {
    const base = yards ?? carry ?? typical ?? 150;
    onChange(clamp(yards === undefined ? base : Math.round((base + d) / 5) * 5));
  };
  return (
    <>
      <Label>Target</Label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="5 yards shorter"
            onClick={() => step(-5)}
            className="h-11 w-11 rounded-full border border-border bg-background flex items-center justify-center active:bg-muted"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            inputMode="numeric"
            aria-label="Target yards"
            value={yards ?? ""}
            placeholder={typical ? String(typical) : "150"}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              onChange(Number.isFinite(n) && n > 0 ? Math.min(MAX_TARGET_YARDS, n) : undefined);
            }}
            className="h-11 w-[4.5rem] bg-transparent text-center font-stats text-[30px] outline-none tabular-nums placeholder:text-muted-foreground/35"
          />
          <button
            type="button"
            aria-label="5 yards longer"
            onClick={() => step(5)}
            className="h-11 w-11 rounded-full border border-border bg-background flex items-center justify-center active:bg-muted"
          >
            <Plus className="h-4 w-4" />
          </button>
          <span className="ml-1 text-[15px] font-normal text-muted-foreground">yds</span>
        </div>
        {carry !== undefined && yards !== carry && (
          <Chip active={false} onClick={() => onChange(carry)} label={`Back to your ${carry} yard carry`}>
            Your carry {carry}
          </Chip>
        )}
      </div>
      {carry === undefined && (
        <p className="mt-2 text-[13px] leading-snug text-muted-foreground">
          {yards === undefined && <>No yardage saved for {club}. Type your carry above. </>}
          Save your carries in <span className="font-semibold text-foreground">Yardages</span> on Home and every block fills in by itself.
        </p>
      )}
    </>
  );
}

// ─── Scoring: pass mark and one shot, then the target ────────────────────────

function ScoreFields({ value, onChange }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void }) {
  const oneShot = value.oneShot && !isRandom(value);
  const simMode = useContext(SimContext);
  const fairway = value.kind === "full" && value.aim === "fairway";
  // Sim needs a number to aim at: a target yardage, or a random block.
  // Fairway blocks score on offline, so they never need one.
  const simTarget = fairway || isRandom(value) || (!!value.yards && !!value.club && value.club !== ANY_CLUB);
  return (
    <div className="animate-in fade-in duration-200">
      {simMode && value.kind === "full" && (
        <p className="mt-3 rounded-[12px] bg-primary/5 px-3 py-2 text-[13px] font-semibold text-primary">
          {simTarget
            ? fairway
              ? "Sim: you type carry and offline for each ball. Inside the fairway counts as a hit."
              : "Sim: you type carry and offline for each ball. Inside the circle counts as a hit."
            : "Sim needs a target yardage. Without one, this block uses Hit and Miss."}
        </p>
      )}
      {!isRandom(value) && (
        <label className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
          <span>
            <span className="block type-item">One shot</span>
            <span className="block text-[13px] text-muted-foreground">One ball, Make or Miss. A pressure shot.</span>
          </span>
          <Switch checked={value.oneShot} onCheckedChange={(on) => onChange({ oneShot: on })} aria-label="One shot" />
        </label>
      )}

      {!oneShot && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="type-item">Pass</span>
          <div className="flex items-center gap-1.5">
            <BigStepper value={Math.min(value.need, value.balls)} onChange={(n) => onChange({ need: n })} label="hits to pass" max={value.balls} />
            <span className="text-[15px] font-normal tabular-nums text-muted-foreground">of {value.balls}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// What counts as a hit on a full swing: a circle on the green, or a fairway.
function AimFields({ value, onChange, yards }: { value: BlockValue; onChange: (patch: Partial<BlockValue>) => void; yards?: number }) {
  const fairway = value.aim === "fairway";
  return (
    <div className="animate-in fade-in duration-200">
      <div className="mb-3 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Target">
        {(["green", "fairway"] as const).map((a) => {
          const on = (value.aim ?? "green") === a;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(a === "fairway" ? { aim: "fairway", fw: value.fw ?? DEFAULT_FAIRWAY } : { aim: "green", radius: value.radius ?? DEFAULT_RADIUS })}
              className={cn(
                "h-10 rounded-[12px] border type-chip transition-colors",
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground active:bg-muted",
              )}
            >
              {a === "green" ? "Green" : "Fairway"}
            </button>
          );
        })}
      </div>
      {fairway ? (
        <>
          <FairwayPicker
            width={value.fw ?? DEFAULT_FAIRWAY}
            carry={value.carryOn ? carryWindow(value) : undefined}
            onChange={(fw) => onChange({ fw })}
          />
          <label className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
            <span>
              <span className="block type-item">Carry range</span>
              <span className="block text-[13px] text-muted-foreground">Optional. The carry has to land in the range too.</span>
            </span>
            <Switch
              checked={!!value.carryOn}
              onCheckedChange={(on) => onChange(on ? { carryOn: true, cmin: carryWindow(value).min, cmax: carryWindow(value).max } : { carryOn: false })}
              aria-label="Carry range"
            />
          </label>
          {value.carryOn && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <BigStepper value={carryWindow(value).min} onChange={(n) => onChange({ cmin: n, cmax: carryWindow(value).max })} label="shortest carry" max={400} step={5} />
              <span className="text-[15px] font-normal text-muted-foreground">to</span>
              <BigStepper value={carryWindow(value).max} onChange={(n) => onChange({ cmin: carryWindow(value).min, cmax: n })} label="longest carry" max={400} step={5} />
            </div>
          )}
        </>
      ) : (
        <DispersionPicker radius={value.radius} yards={yards} onChange={(radius) => onChange({ radius })} />
      )}
    </div>
  );
}

// ─── More: cue, tip, drills, training aid, target note ───────────────────────

function MoreFields({
  value,
  onChange,
  aids,
  onAddAid,
  scored,
  alwaysOpen = false,
}: {
  value: BlockValue;
  onChange: (patch: Partial<BlockValue>) => void;
  aids: string[];
  onAddAid: (name: string) => Promise<string | null>;
  scored: boolean;
  alwaysOpen?: boolean; // the edit sheet's row already opens and closes it
}) {
  const hasExtras = !!(value.focus || value.tip || value.aid || value.target);
  const [open, setOpen] = useState(alwaysOpen || hasExtras);
  const [panel, setPanel] = useState<"none" | "drills" | "aids">("none");
  const [newAid, setNewAid] = useState("");

  const pickDrill = (d: LibraryDrill) => {
    const tip = (value.group && d.clubTips?.[value.group]) || d.tip;
    onChange({ focus: d.name, tip });
    setPanel("none");
  };

  const saveNewAid = async () => {
    const added = await onAddAid(newAid);
    if (added) onChange({ aid: added });
    setNewAid("");
    setPanel("none");
  };

  const input = "w-full rounded-[10px] border border-border bg-background px-3 text-[15px] outline-none focus:border-primary placeholder:text-muted-foreground/50";

  return (
    <div className={alwaysOpen ? undefined : "mt-3"}>
      {!alwaysOpen && <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-2 text-[15px] font-bold text-primary"
      >
        <span>More{!open && <span className="font-semibold text-muted-foreground">: cue, tip, drill, aid</span>}</span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>}

      {open && (
        <div className="space-y-2 animate-in fade-in duration-200">
          <input
            type="text"
            aria-label="Cue"
            value={value.focus}
            onChange={(e) => onChange({ focus: e.target.value })}
            placeholder="Cue, e.g. Start it at the flag"
            maxLength={200}
            className={cn(input, "h-11 font-semibold placeholder:font-normal")}
          />
          <textarea
            aria-label="Tip"
            value={value.tip}
            onChange={(e) => onChange({ tip: e.target.value })}
            placeholder="Tip: how to do it, or what to feel"
            rows={3}
            maxLength={600}
            className={cn(input, "resize-y py-2 text-[15px] leading-snug")}
          />
          {scored && (
            <input
              type="text"
              aria-label="Target note"
              value={value.target}
              onChange={(e) => onChange({ target: e.target.value })}
              placeholder="Target note, e.g. back left flag"
              maxLength={60}
              className={cn(input, "h-11 text-[15px]")}
            />
          )}

          {value.aid && (
            <div className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-background pl-3 pr-1 py-1 text-[13px] font-semibold text-primary">
              Aid: {value.aid}
              <button type="button" aria-label="Remove aid from this block" onClick={() => onChange({ aid: "" })} className="rounded-full p-1">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4">
            {value.kind === "full" && <button
              type="button"
              onClick={() => setPanel((p) => (p === "drills" ? "none" : "drills"))}
              aria-expanded={panel === "drills"}
              className="text-[13px] font-semibold text-primary py-1.5 inline-flex items-center gap-1"
            >
              {panel === "drills" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Browse drills
            </button>}
            <button
              type="button"
              onClick={() => setPanel((p) => (p === "aids" ? "none" : "aids"))}
              aria-expanded={panel === "aids"}
              className="text-[13px] font-semibold text-primary py-1.5 inline-flex items-center gap-1"
            >
              {panel === "aids" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Training aid
            </button>
          </div>

          {panel === "drills" && value.kind === "full" && <DrillBrowser onPick={pickDrill} onClose={() => setPanel("none")} />}

          {panel === "aids" && (
            <div className="rounded-[12px] border border-border bg-background p-3">
              {aids.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {aids.map((a) => (
                    <Chip key={a} active={value.aid === a} onClick={() => { onChange({ aid: value.aid === a ? "" : a }); setPanel("none"); }}>{a}</Chip>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-muted-foreground">No aids yet. Add one you own and it's saved to My aids in your bag.</p>
              )}
              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  aria-label="New training aid"
                  value={newAid}
                  onChange={(e) => setNewAid(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") saveNewAid(); }}
                  placeholder="New aid, e.g. Alignment sticks"
                  maxLength={MAX_AID_LENGTH}
                  className="h-9 min-w-0 flex-1 rounded-[10px] border border-border bg-card px-3 text-[15px] outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={saveNewAid}
                  disabled={!newAid.trim()}
                  className="h-9 shrink-0 rounded-[10px] bg-primary px-3 text-[13px] font-bold text-primary-foreground disabled:opacity-40"
                >
                  Add
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Drill browser (inside More) ──────────────────────────────────────────────

function DrillBrowser({ onPick, onClose }: { onPick: (d: LibraryDrill) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LIBRARY.filter((d) =>
      (category === "All" || d.category === category) &&
      (!q || d.name.toLowerCase().includes(q) || d.tip.toLowerCase().includes(q)),
    );
  }, [query, category]);

  return (
    <div className="rounded-[12px] border border-border bg-background p-3">
      <div className="flex items-center gap-2 rounded-[10px] border border-border px-2.5">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          aria-label="Search drills"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search drills"
          className="h-9 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        />
        <button type="button" aria-label="Close drills" onClick={onClose} className="p-1 text-muted-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {LIBRARY_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3 type-chip",
              category === c ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="mt-2 max-h-72 overflow-y-auto space-y-1.5">
        {results.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">No drills match "{query}".</p>}
        {results.map((d) => (
          <button
            key={`${d.category}-${d.name}`}
            type="button"
            onClick={() => onPick(d)}
            className="w-full rounded-[10px] border border-border bg-card px-3 py-2.5 text-left active:bg-muted"
          >
            <p className="text-[15px] font-semibold leading-tight">{d.name}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground leading-snug line-clamp-2">{d.tip}</p>
            <p className="mt-1 text-primary type-tag">{d.category}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
