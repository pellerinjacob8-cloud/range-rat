import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { useMemo, useState, useEffect, useRef } from "react";
import { BlockSessionView } from "@/components/BlockSessionView";
import { PreviewSheet, minutesLabel, roughMinutes, type PreviewData } from "@/components/PreviewSheet";
import { loadRunMode, type RunMode } from "@/lib/runMode";
import { SimReport } from "@/components/SimEntry";
import { allSimShots, simReady, type BlockShots } from "@/lib/simShots";
import { saveSimMode, startSimMode } from "@/lib/simMode";
import { Bookmark, BookmarkCheck, Check, ChevronDown, ChevronRight, Flame, Lock, Library, MoreHorizontal, Pencil, Plus, RotateCcw, Ruler, Share, Sparkles, Star, TextCursorInput, Trash2, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { StartBar } from "@/components/StartBar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  loadFavoritesAsync,
  saveCustomSessionAsync,
  deleteFavorite,
  restoreFavorite,
  renameFavoriteAsync,
  isAtFreeLimit,
  FREE_LIMIT,
  type Favorite,
} from "@/lib/favorites";
import { FINAL_TEST_ID, TIMES, type TimeAvailable } from "@/lib/drills";
import {
  BALL_TOTALS,
  MAX_TARGET_BALLS,
  MIN_TARGET_BALLS,
  PLANS,
  areasOf,
  buildPlan,
  blocksToDrills,
  drillsToBlocks,
  estimateMinutes,
  levelFrom,
  pickFocus,
  pickNeglected,
  pickWedge,
  totalBalls,
  type AddOn,
  type PlanKind,
  type TrackedSession,
  type PlanFocus,
  type PlanLength,
  type PlanLevel,
  type PracticeBlock,
  type RoundStats,
  type SwingYards,
} from "@/lib/practicePlan";
import { fetchProfile, fetchHandicapHistory, fetchPlayableBag, fetchSessions, fetchYardages, saveHandicapSnapshot, saveProfile } from "@/lib/db";
import { QuizSheet } from "@/components/QuizSheet";
import { ShortQuizSheet } from "@/components/ShortQuizSheet";
import { BuildCards, MoreOptionsRow } from "@/components/BuildCards";
import { shortQuizRun, type ShortQuizAnswers, type ShortQuizSession } from "@/lib/shortQuiz";
import type { PracticeArea } from "@/lib/areas";
import { focusInfo, rememberNoHandicap, skippedHandicap, type QuizAnswers, type QuizSession } from "@/lib/quizPlan";
import { addRecentSession, forgetSession, freshBlocks, keepUnstarred, linkSavedRun, loadLastSession, loadRecentSessions, saveLastSession, type LastSession } from "@/lib/lastSession";
import { quickStartStep, quickStartBlocks } from "@/lib/quickStart";
import { track } from "@/lib/trackEvent";
import type { Club } from "@/lib/db";
import {
  PUTTING_MODES,
  MINUTES_PER_STATION,
  planStations,
  categoryLabel,
  summarizeSession,
  summarizeStation,
  SETS_PER_STATION,
  LONG_TARGET_FT,
  type PuttStation,
  type PuttingMode,
  type PuttingSessionConfig,
  type SetResult,
  type StationResult,
} from "@/lib/putting";
import { PuttingSessionView } from "@/components/PuttingSessionView";
import { loadProfileName } from "@/lib/profile";
import { cn } from "@/lib/utils";
import { VerifyEmailCard } from "@/components/VerifyEmail";
import { loadSharedSession, shareSession, SHARE_CODE_RE } from "@/lib/sessionShare";
import { FOR_YOU_BUCKET, canRunAgain, freePlanThisWeek, usedForYouThisWeek } from "@/lib/freeTaste";
import { loadUsual, type Usual } from "@/lib/usual";
import { putBuilderDraft, takeUnsavedRun } from "@/lib/unsavedRun";
import { BUILD_FOR_ME, BUILD_MYSELF, MOST_RUN, MY_SESSIONS, PRACTICE_CARDS, loadSessionCount, rememberSessionCount, type PracticeCardKey } from "@/components/PracticeAreas";
import { CARD_SUB, CARD_SURFACE, IconTile, NavCard, SOFT_TILE } from "@/components/NavCard";
import { ShareCard } from "@/components/ShareCard";
import { shareMoment, type ShareMoment } from "@/lib/shareMoment";
import { LibraryLink, useLibrarySave } from "@/components/library/LibraryButtons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { areaOfBlocks, ballsIn, ballsPlayed, ballsScored, endedEarly, holedLine, passed, finalTestHistory, passLine, scoredShotsLine, scoredResults, shortBallsOf, type BlockTaps, type SavedBlockScore, type SavedBlockScores } from "@/lib/blockScores";

export const Route = createFileRoute("/practice")({
  validateSearch: (search: Record<string, unknown>) => ({
    start: search.start === "quick" ? ("quick" as const) : undefined,
    shared: typeof search.shared === "string" && SHARE_CODE_RE.test(search.shared) ? search.shared : undefined,
    // From the session builder: run a just-saved session
    run: typeof search.run === "string" && /^(custom|fav)-[\w-]{1,40}$/.test(search.run) ? search.run : undefined,
    // From the X on Home's Resume card: open the unfinished session on its End pop up
    end: search.end === "1" || search.end === 1 || search.end === true ? true : undefined,
    // From the session builder: run a session that wasn't saved (free limit)
    once: search.once === "1" || search.once === 1 || search.once === true ? true : undefined,
    // Which part of Practice to open: the range builder, the Putting Green, or
    // My sessions. "quiz" opens the range quiz on the Practice tab. "build"
    // and "mine" are older links.
    open: ["mine", "build", "range", "putting", "sessions", "quiz"].includes(search.open as string)
      ? (search.open as "mine" | "build" | "range" | "putting" | "sessions" | "quiz")
      : undefined,
    // With open=range: the plan to pick (from the Pro welcome screen)
    plan: PLANS.find((p) => p.value === search.plan)?.value,
    // From Home's Run it again row: the last range run kept on this phone
    last: search.last === "1" || search.last === 1 || search.last === true ? true : undefined,
    // From the Start button or the Practice picker: the most repeated session (src/lib/usual.ts)
    usual: search.usual === "1" || search.usual === 1 || search.usual === true ? true : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Range Rat: Practice" },
      {
        name: "description",
        content:
          "A simple range session built from your bag: one club, a ball count, and one thing to focus on at a time.",
      },
    ],
  }),
  component: PracticePage,
});

// ─── LocalStorage ────────────────────────────────────────────────────────────

const ACTIVE_KEY = "range-rat:active-session";
const PREFS_KEY  = "range-rat:plan-prefs";

// "unsaved": built in the builder and run without saving it
type RunSource = "plan" | "saved" | "custom" | "shared" | "unsaved";

interface RunState {
  blocks: PracticeBlock[];
  index: number;
  label: string;
  source: RunSource;
  focus?: PlanFocus | null;
  // Usage event details (plan kind and length). Never a user-entered name.
  goal?: string;
  bucket?: string;
  shareCode?: string; // link code when started from a shared session
  sourceId?: string;  // saved session (favorite) id, so scored results can show on its card
  taps?: BlockTaps;   // scored blocks: Hit / Miss taps per block id
  quiz?: QuizAnswers; // what the golfer picked, when the quiz built it
  mode?: RunMode;     // this run only: Putting and Chipping quizzes open in Guided
  sim?: boolean;      // Range (off) or Sim for the next balls, flipped any time
  shots?: BlockShots; // Sim mode: carry and offline per ball, per block id
  checked?: string[]; // Checklist mode: blocks checked off
}

interface DoneState {
  blocks: PracticeBlock[];
  blocksDone: number;
  balls: number;
  label: string;
  source: RunSource;
  focus?: PlanFocus | null;
  scores: SavedBlockScore[]; // scored blocks the golfer tapped
  usedForYou: boolean;       // finished a Built for you block
  skippedTest: boolean;      // the final test wasn't played: the rest can still be complete
  finalBefore: { last: number; best: number } | null; // final test scores before this one
}

interface PlanPrefs {
  plan: PlanKind;
  length: PlanLength;
  addOns: AddOn[];
  forYou: boolean;
  level?: PlanLevel;
  lastBalls?: number | null; // ball total picked for the last session started
  balls?: number | null;     // older name for lastBalls (saved by the first version)
}

function loadPrefs(): PlanPrefs {
  const fallback: PlanPrefs = { plan: "standard", length: "quick", addOns: [], forYou: true };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<PlanPrefs>) } : fallback;
  } catch { return fallback; }
}

function savePrefs(p: PlanPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch {}
}

function loadActiveRun(): RunState | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.run?.blocks?.length) return parsed.run as RunState;
    // Session started before the block redesign: resume it in the block view.
    if (Array.isArray(parsed?.session) && parsed.session.length > 0) {
      const done = new Set<string>(parsed.done ?? []);
      const blocks = drillsToBlocks(parsed.session);
      const firstOpen = blocks.findIndex((b) => !done.has(b.id));
      return { blocks, index: firstOpen === -1 ? blocks.length - 1 : firstOpen, label: "Practice", source: "saved" };
    }
    return null;
  } catch { return null; }
}

function persistActiveRun(run: RunState) {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({
      type: "practice",
      route: "/practice",
      label: run.label,
      subtitle: `Block ${run.index + 1} of ${run.blocks.length}`,
      run,
    }));
  } catch {}
}

function clearActiveSession() {
  try { localStorage.removeItem(ACTIVE_KEY); } catch {}
}

// Putting active-session snapshot, kept separate from the range's since the
// two flows share nothing (no block list, no clubs).
interface ActivePuttingData {
  config: PuttingSessionConfig;
  stations: PuttStation[];
  results: StationResult[];
  currentSets: SetResult[];
}

function loadActivePutting(): ActivePuttingData | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.puttingRunner ?? null;
  } catch { return null; }
}

function persistActivePutting(runner: ActivePuttingData) {
  try {
    const totalStations = runner.stations.length;
    const stationsDone = runner.results.length;
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({
      type: "putting",
      route: "/practice",
      label: "Putting Green",
      subtitle: `Station ${Math.min(stationsDone + 1, totalStations)} of ${totalStations}`,
      puttingRunner: runner,
    }));
  } catch {}
}

interface SavedSession {
  id: string;
  area?: PracticeArea; // putting or chipping when every block is; else the range
  completedAt: string;
  filters: { goal: string; bucket: string; time: number };
  totalBalls: number;
  drillCount: number;
  practiceAreas?: string[];
  blockScores?: SavedBlockScores;
}

// Records balls hit and blocks done so Home's weekly count keeps working.
// Only scored blocks from custom sessions save results (block_scores).
// `hit` can include blocks ended early, cut down to the balls hit in them;
// `blocksDone` counts only the finished ones.
function saveRangeSession(hit: PracticeBlock[], blocksDone: number, label: string, bucket = "plan", blockScores?: SavedBlockScores): SavedSession {
  const record: SavedSession = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    completedAt: new Date().toISOString(),
    filters: { goal: label, bucket, time: estimateMinutes(hit) },
    totalBalls: totalBalls(hit),
    drillCount: blocksDone,
    area: areaOfBlocks(hit),
    practiceAreas: areasOf(hit),
    ...(blockScores?.blocks.length || blockScores?.shortBalls ? { blockScores } : {}),
  };
  import("@/lib/db")
    .then(({ saveSession: dbSave }) => dbSave(record).catch(() => dbSave(record)))
    .catch(() => {
      toast.error("Session finished, but it couldn't sync to your stats. Check your connection.");
    });
  return record;
}

// Putting session record. totalBalls/makes are the sum across every scored
// set actually completed (a quit-early session still saves what was done).
function savePuttingSession(results: StationResult[], config: PuttingSessionConfig): SavedSession {
  const { attempts, makes } = summarizeSession(results);
  const timeMinutes = config.time === "unlimited" ? 0 : config.time;
  const record: SavedSession = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    completedAt: new Date().toISOString(),
    filters: { goal: `putting-${config.mode}`, bucket: String(config.ballCount), time: timeMinutes },
    totalBalls: attempts,
    drillCount: results.reduce((s, r) => s + r.sets.length, 0),
  };
  import("@/lib/db")
    .then(({ saveSession: dbSave }) => {
      const payload = {
        id: record.id,
        completedAt: record.completedAt,
        filters: record.filters,
        totalBalls: record.totalBalls,
        drillCount: record.drillCount,
        area: "putting" as const,
        makes,
        attempts,
      };
      return dbSave(payload).catch(() => dbSave(payload));
    })
    .catch(() => {
      toast.error("Session finished, but it couldn't sync to your stats. Check your connection.");
    });
  return record;
}

// Share sheet for a session, with a toast for anything but a normal share.
// `from` says which screen it came from; the session name is never tracked.
async function shareBlocks(name: string, blocks: PracticeBlock[], from: "done" | "saved" | "custom") {
  const { result, code } = await shareSession(name, blocks, loadProfileName());
  if (result === "cancelled") return;
  if (result === "failed") {
    toast.error("Couldn't create the share link. Check your connection and try again.");
    return;
  }
  if (result === "copied") toast.success("Link copied. Send it to anyone.");
  track("session_shared", { from, blocks: blocks.length, code });
}

const FOCUS_LABEL: Record<PlanFocus, string> = {
  "tee-shots": "tee shots",
  "approach": "approach shots",
  "short-game": "wedge work",
  "putting": "putting",
};

// ─── Page ────────────────────────────────────────────────────────────────────

function PracticePage() {
  const { start, shared, run: runId, once, end, open, plan: planFromLink, usual, last: runLast } = Route.useSearch();
  const { isPro, user } = useAuth();
  const navigate = useNavigate();
  const [proOpen, setProOpen] = useState(false);
  const [proText, setProText] = useState("");
  const openPro = (text: string) => { setProText(text); setProOpen(true); };

  // Builder choices, remembered between visits
  const [prefs] = useState(loadPrefs);
  const [planKind, setPlanKind] = useState<PlanKind>(prefs.plan);
  const [length, setLength] = useState<PlanLength>(prefs.length);
  const [addOns, setAddOns] = useState<AddOn[]>(prefs.addOns);
  const [forYouOn, setForYouOn] = useState(prefs.forYou);
  const [levelOverride, setLevelOverride] = useState<PlanLevel | null>(prefs.level ?? null);
  // Ball total: every new session starts on the plan's own counts. The total
  // from the last session started shows as a one tap "Last used" chip.
  const [ballsPick, setBallsPick] = useState<"plan" | "last" | "other" | number>("plan");
  // Build tab: length, add-ons and level sit in a closed Adjust panel.
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [ballsOtherStr, setBallsOtherStr] = useState("");
  const [lastBalls, setLastBalls] = useState<number | null>(prefs.lastBalls ?? prefs.balls ?? null);
  const otherBalls = (() => {
    const n = parseInt(ballsOtherStr, 10);
    return n >= MIN_TARGET_BALLS && n <= MAX_TARGET_BALLS ? n : null;
  })();
  const targetBalls: number | null =
    ballsPick === "plan" ? null
    : ballsPick === "last" ? lastBalls
    : ballsPick === "other" ? otherBalls
    : ballsPick;

  useEffect(() => {
    savePrefs({ plan: planKind, length, addOns, forYou: forYouOn, level: levelOverride ?? undefined, lastBalls });
  }, [planKind, length, addOns, forYouOn, levelOverride, lastBalls]);

  // Level comes from handicap (cached so it doesn't flash), then the old
  // self-rated level, unless the golfer picked one here.
  const [handicap, setHandicap] = useState<number | undefined>(() => {
    try {
      const cached = localStorage.getItem("rangeRat_handicap");
      return cached !== null ? Number(cached) : undefined;
    } catch { return undefined; }
  });
  const [selfLevel] = useState<string | null>(() => {
    try { return localStorage.getItem("rangeRat_level"); } catch { return null; }
  });
  const level: PlanLevel = levelOverride ?? levelFrom(handicap, selfLevel);

  // Build tab: the quiz, and the plan screen (Pro plans and Built for you)
  const [quizOpen, setQuizOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  // Opened from the quiz on the Practice tab: Back returns there
  const [planFromPicker, setPlanFromPicker] = useState(false);
  // The account loaded and has no handicap: the quiz asks for it once.
  const [noHandicap, setNoHandicap] = useState(false);
  // Name of the newest range session, for phones with no last session kept yet
  const [lastRangeName, setLastRangeName] = useState<string | null>(null);
  const [lastPreview, setLastPreview] = useState<LastSession | null>(null);

  const [latestStats, setLatestStats] = useState<RoundStats | undefined>(undefined);
  const [userBag, setUserBag] = useState<Club[]>([]);
  const [bagLoaded, setBagLoaded] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [yardages, setYardages] = useState<Record<string, SwingYards>>({});
  const [history, setHistory] = useState<TrackedSession[]>([]);
  // Finished runs with scored blocks, newest first, for the session cards.
  const [scoreHistory, setScoreHistory] = useState<{ completedAt: string; scores: SavedBlockScores }[]>([]);
  // Finished Putting Green sessions, newest first, for Last and Best on the mode cards.
  const [puttHistory, setPuttHistory] = useState<PuttRun[]>([]);
  // Free accounts: has this week's free Built for you session been used?
  // null until sessions load, so the free card doesn't flash.
  const [forYouUsed, setForYouUsed] = useState<boolean | null>(null);
  // Finished sessions (all areas) saved before this visit: null until loaded,
  // so first_session_completed only fires when the count is known.
  const priorSessions = useRef<number | null>(null);

  useEffect(() => {
    fetchProfile().then((p) => {
      if (!p) return;
      setHandicap(p.handicap);
      setNoHandicap(p.handicap === undefined);
      try {
        if (p.handicap !== undefined) localStorage.setItem("rangeRat_handicap", String(p.handicap));
        else localStorage.removeItem("rangeRat_handicap");
      } catch {}
    }).catch(() => {}).finally(() => setProfileLoaded(true));
    fetchHandicapHistory().then((h) => {
      // Built for you reads the last course round: sim rounds and index updates don't count
      const courseRounds = h.filter((r) => r.kind === "round" && r.roundType !== "sim");
      const latest = courseRounds[courseRounds.length - 1];
      if (latest) setLatestStats({ gir: latest.gir, fairways: latest.fairways, putts: latest.putts, upAndDowns: latest.upAndDowns });
    });
    fetchPlayableBag().then((b) => { setUserBag(b); setBagLoaded(true); }).catch(() => setBagLoaded(true));
    fetchYardages().then(setYardages).catch(() => {});
    fetchSessions()
      .then((all) => {
        priorSessions.current = all.length;
        const range = all.filter((x) => (x.area ?? "range") === "range");
        setHistory(range);
        // Putting Green and Chipping page runs have no saved session to go back to
        const builder = all.filter((x) => !/^(putting|chipping)-/.test(x.filters?.goal ?? ""));
        setLastRangeName([...builder].sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0]?.filters?.goal ?? null);
        setScoreHistory(all.flatMap((x) => (x.blockScores?.blocks.length ? [{ completedAt: x.completedAt, scores: x.blockScores }] : [])));
        setPuttHistory(all.flatMap((x): PuttRun[] => {
          const goal = x.filters?.goal ?? "";
          if (x.area !== "putting" || !goal.startsWith("putting-") || x.makes == null || !x.attempts) return [];
          return [{ completedAt: x.completedAt, mode: goal.slice("putting-".length), makes: x.makes, attempts: x.attempts }];
        }).sort((a, b) => b.completedAt.localeCompare(a.completedAt)));
        setForYouUsed(usedForYouThisWeek(all));
      })
      .catch(() => {});
  }, []);

  // Free accounts can run the Standard plan and this week's free Pro plan,
  // even if another Pro plan was remembered from before.
  const freePlan = freePlanThisWeek();
  const plan_: PlanKind = isPro || planKind === freePlan ? planKind : "standard";
  // Built for you: always on Pro, once a week on free accounts.
  const freeForYou = !isPro && forYouUsed === false;
  const canForYou = isPro || freeForYou;
  const isStandard = plan_ === "standard";

  const focusPick = useMemo(() => pickFocus(latestStats), [latestStats]);
  const neglected = useMemo(() => pickNeglected(history), [history]);
  const activeFocus: PlanFocus | null = canForYou && isStandard && forYouOn && focusPick ? focusPick.focus : null;
  // Practice balance only adds something on a Quick session that doesn't already include it.
  const activeBalance: AddOn | null =
    canForYou && isStandard && forYouOn && length === "quick" && neglected && !addOns.includes(neglected.addOn)
      ? neglected.addOn
      : null;
  const hasForYou = !!(focusPick && focusPick.focus !== "putting") || !!neglected;

  const plan = useMemo(
    () => buildPlan({ plan: plan_, length, addOns, level, focus: activeFocus, balance: activeBalance, targetBalls }, userBag, yardages),
    [plan_, length, addOns, level, activeFocus, activeBalance, targetBalls, userBag, yardages],
  );
  const quickMinutes = useMemo(
    () => estimateMinutes(buildPlan({ length: "quick", addOns, level, focus: activeFocus, balance: activeBalance }, userBag, yardages)),
    [addOns, level, activeFocus, activeBalance, userBag, yardages],
  );
  const fullMinutes = useMemo(
    () => estimateMinutes(buildPlan({ length: "full", addOns: [], level, focus: activeFocus }, userBag, yardages)),
    [level, activeFocus, userBag, yardages],
  );

  const [run, setRun] = useState<RunState | null>(() => loadActiveRun());
  const [done, setDone] = useState<DoneState | null>(null);

  // Putting: a separate state track (no block list, no clubs).
  const [puttingConfig, setPuttingConfig] = useState<PuttingSessionConfig | null>(() => loadActivePutting()?.config ?? null);
  const [puttingStations, setPuttingStations] = useState<PuttStation[]>(() => loadActivePutting()?.stations ?? []);
  const [puttingResults, setPuttingResults] = useState<StationResult[]>(() => loadActivePutting()?.results ?? []);
  const [puttingCurrentSets, setPuttingCurrentSets] = useState<SetResult[]>(() => loadActivePutting()?.currentSets ?? []);
  const [puttingFinalResults, setPuttingFinalResults] = useState<StationResult[] | null>(null);
  const [puttingCompletedRecord, setPuttingCompletedRecord] = useState<SavedSession | null>(null);

  // Which practice area the builder is showing. A resumed session skips the
  // picker and lands back in its own area.
  const [areaView, setAreaView] = useState<"picker" | "range" | "putting" | "sessions">(() => {
    if (loadActivePutting()) return "putting";
    if (loadActiveRun()) return "range";
    return "picker";
  });
  // My sessions: which tab, and the screen Back returns to
  const [sessionsTab, setSessionsTab] = useState<SessionsTab>("favorites");
  const [sessionsFrom, setSessionsFrom] = useState<"picker" | "range">("picker");
  const openSessions = (from: "picker" | "range", tab: SessionsTab = "favorites") => {
    setSessionsFrom(from);
    setSessionsTab(tab);
    setAreaView("sessions");
    window.scrollTo(0, 0);
  };
  const [favorites, setFavorites] = useState<Favorite[]>([]);

  const resetAll = () => {
    clearActiveSession();
    setRun(null);
    setDone(null);
    setPuttingConfig(null);
    setPuttingStations([]);
    setPuttingResults([]);
    setPuttingCurrentSets([]);
    setPuttingFinalResults(null);
    setPuttingCompletedRecord(null);
    setAreaView("picker");
    setPlanOpen(false);
  };

  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const reloadFavorites = () => loadFavoritesAsync().then((f) => { setFavorites(f); setFavoritesLoaded(true); });

  useEffect(() => {
    reloadFavorites();
    window.addEventListener("focus", reloadFavorites);
    return () => window.removeEventListener("focus", reloadFavorites);
  }, []);

  // The last known count fills the My sessions bar until the sessions finish loading.
  const [rememberedCount] = useState(loadSessionCount);
  useEffect(() => {
    if (!favoritesLoaded) return;
    rememberSessionCount(favorites.length);
  }, [favoritesLoaded, favorites.length]);

  // From the session builder: ?open=sessions shows My sessions; ?run=<id> starts
  // the session just saved (unless one is already in progress). Params are
  // cleared once handled so a refresh doesn't repeat it.
  const builderHandled = useRef(false);
  useEffect(() => {
    if (!runId && !open) { builderHandled.current = false; return; } // ready for the next link
    if (builderHandled.current) return;
    if ((runId || open === "sessions") && !favoritesLoaded) return;
    builderHandled.current = true;
    if (planFromLink) {
      setPlanKind(planFromLink);
      setPlanFromPicker(false);
      setPlanOpen(isPro || planFromLink === freePlan);
    }
    if (open === "quiz") {
      // A session in progress stays on screen instead
      if (!run && !(puttingConfig && puttingStations.length > 0)) {
        setDone(null);
        setAreaView("picker");
        setQuizOpen(true);
      }
    } else if (open === "putting") setAreaView(run ? "range" : "putting");
    else if (open === "build" || open === "range") setAreaView("range");
    else openSessions("picker");
    if (runId) {
      const fav = favorites.find((f) => f.id === runId);
      if (fav && !run && !(puttingConfig && puttingStations.length > 0)) startFavorite(fav, "custom");
      else if (!fav) toast.error("Couldn't open that session. It's in My sessions.");
      else toast("Finish or end the session you're in first. Your new session is in My sessions.");
    }
    navigate({ to: "/practice", search: {}, replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, open, favoritesLoaded, favorites]);

  // ?end=1 (the X on Home's Resume card): the unfinished session opens on its
  // End pop up, one time.
  const [startEnding, setStartEnding] = useState(!!end);
  useEffect(() => {
    if (!end) return;
    setStartEnding(false);
    navigate({ to: "/practice", search: {}, replace: true });
  }, [end, navigate]);

  // ?once=1: start the session the builder handed over without saving it. The
  // param is cleared so a refresh resumes the run instead.
  const onceHandled = useRef(false);
  useEffect(() => {
    if (!once || onceHandled.current) return;
    onceHandled.current = true;
    const built = takeUnsavedRun();
    if (built && !run && !(puttingConfig && puttingStations.length > 0)) {
      setAreaView("range");
      setDone(null);
      const blocks = drillsToBlocks(built.drills);
      const goal = built.goal ?? "custom";
      setRun({ blocks, index: 0, label: built.name, source: "unsaved", goal, bucket: built.bucket, ...(built.guided ? { mode: "guided" as const } : {}), sim: startSimMode(built.drills) });
      // In My sessions right away, even if this run is never finished
      addRecentSession(user?.id, { label: built.name, blocks, goal, bucket: built.bucket, source: "unsaved", at: new Date().toISOString() });
      track("session_started", { area: areaOfBlocks(blocks), goal, bucket: built.bucket ?? null });
    }
    navigate({ to: "/practice", search: {}, replace: true });
  }, [once, run, puttingConfig, puttingStations, navigate, user?.id]);

  // Persist the active range run whenever it moves
  useEffect(() => {
    if (run) persistActiveRun(run);
  }, [run]);

  // Persist the putting runner whenever its progress changes
  useEffect(() => {
    if (puttingConfig && puttingStations.length > 0) {
      persistActivePutting({ config: puttingConfig, stations: puttingStations, results: puttingResults, currentSets: puttingCurrentSets });
    }
  }, [puttingConfig, puttingStations, puttingResults, puttingCurrentSets]);

  const startPlan = () => {
    if (plan.length === 0) return;
    setDone(null);
    setRun({
      blocks: plan,
      index: 0,
      label: isStandard
        ? (length === "quick" ? "Quick session" : "Full session")
        : PLANS.find((p) => p.value === plan_)?.label ?? "Practice",
      source: "plan",
      focus: activeFocus,
      goal: plan_,
      bucket: length,
    });
    const setTotal = targetBalls != null && plan_ !== "play-holes";
    track("session_started", { area: "range", goal: plan_, bucket: length, balls: totalBalls(plan), set_total: setTotal });
    if (setTotal) setLastBalls(targetBalls);
    setBallsPick("plan");
  };

  // The quiz: Start runs what it built, Edit opens the same blocks in the builder.
  const startQuiz = (session: QuizSession, answers: QuizAnswers) => {
    if (session.blocks.length === 0) return;
    setQuizOpen(false);
    setDone(null);
    const goal = `quiz-${answers.focus}`;
    const bucket = answers.balls ? `${answers.balls}-balls` : String(answers.minutes);
    setRun({ blocks: session.blocks, index: 0, label: session.label, source: "plan", goal, bucket, quiz: answers });
    track("session_started", { area: "range", goal, bucket, balls: session.balls });
  };

  const editQuiz = (session: Pick<QuizSession, "label" | "blocks">) => {
    putBuilderDraft({ name: session.label, drills: blocksToDrills(session.blocks) });
    setQuizOpen(false);
    navigate({ to: "/custom-session", search: { draft: true } });
  };

  // The Putting quiz runs the same way; Chipping hands its session over from /chipping.
  const startPuttQuiz = (session: ShortQuizSession, answers: ShortQuizAnswers) => {
    setQuizOpen(false);
    setDone(null);
    const { goal, bucket } = shortQuizRun("putt", answers);
    setRun({ blocks: session.blocks, index: 0, label: session.label, source: "unsaved", goal, bucket, mode: "guided" });
    track("session_started", { area: "putting", goal, bucket, balls: session.balls });
  };

  // The quiz's handicap card. "I don't know" is kept on the phone and never asked again.
  const answerHandicap = (value: number | null) => {
    setNoHandicap(false);
    if (value === null) { rememberNoHandicap(); return; }
    setHandicap(value);
    (async () => {
      const p = await fetchProfile();
      if (!p) throw new Error("No profile");
      await saveProfile({ ...p, handicap: value });
      try { localStorage.setItem("rangeRat_handicap", String(value)); } catch {}
      await saveHandicapSnapshot(value);
    })().catch(() => toast.error("Your handicap didn't save. You can add it in Stats."));
  };

  // The last range session, when this golfer can still run it: not a Pro plan
  // or Built for you session that's locked right now. Phones with nothing kept
  // yet fall back to the newest finished session, if its blocks can be found.
  const canRunKept = (kept: LastSession): boolean => canRunAgain(kept, isPro, canForYou);
  const lastSession = (): LastSession | null => {
    const kept = loadLastSession(user?.id);
    if (kept) return canRunKept(kept) ? kept : null;
    if (lastRangeName === "Quick session" || lastRangeName === "Full session") {
      const len: PlanLength = lastRangeName === "Quick session" ? "quick" : "full";
      const blocks = buildPlan({ length: len, addOns: [], level }, userBag, yardages);
      return blocks.length ? { label: lastRangeName, blocks, goal: "standard", bucket: len, source: "plan" } : null;
    }
    const fav = favorites.find((f) => f.name === lastRangeName);
    if (!fav) return null;
    const source = fav.sessionInput === null ? "custom" as const : "saved" as const;
    return { label: fav.name, blocks: drillsToBlocks(fav.session), goal: source, source, sourceId: fav.id };
  };

  const startLast = (l: LastSession) => {
    setDone(null);
    setRun({ blocks: freshBlocks(l.blocks), index: 0, label: l.label, source: l.source, goal: l.goal, bucket: l.bucket, sourceId: l.sourceId, quiz: l.quiz, sim: startSimMode(l.blocks) });
    track("session_started", { area: areaOfBlocks(l.blocks), goal: l.goal, bucket: l.bucket ?? null, run_last: true });
  };

  // ?last=1 (Home's Run it again row): start the last run, one time. A session
  // in progress stays on screen instead.
  const lastHandled = useRef(false);
  useEffect(() => {
    if (!runLast) { lastHandled.current = false; return; }
    if (lastHandled.current) return;
    const kept = loadLastSession(user?.id);
    // Built for you on a free account: wait to know if this week's is used
    if (kept?.blocks.some((b) => b.forYou) && !isPro && forYouUsed === null) return;
    lastHandled.current = true;
    if (run || (puttingConfig && puttingStations.length > 0)) toast("Finish or end the session you're in first.");
    else if (kept && canRunKept(kept)) startLast(kept);
    navigate({ to: "/practice", search: {}, replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runLast, user?.id, isPro, forYouUsed]);

  // Quick start (?start=quick): once the bag and level are known, start a
  // Standard Quick session one time. A session already in progress resumes
  // instead. The param is cleared so a refresh resumes rather than restarts.
  const quickHandled = useRef(false);
  const [quickPending, setQuickPending] = useState(start === "quick");
  useEffect(() => {
    const step = quickStartStep({
      requested: start === "quick",
      alreadyHandled: quickHandled.current,
      hasActiveRun: !!run || (!!puttingConfig && puttingStations.length > 0),
      dataLoaded: bagLoaded && profileLoaded,
    });
    if (step === "none" || step === "wait") return;
    quickHandled.current = true;
    if (step === "start") {
      const blocks = quickStartBlocks(level, userBag, yardages);
      if (blocks.length > 0) {
        setDone(null);
        setRun({ blocks, index: 0, label: "Quick session", source: "plan", focus: null, goal: "standard", bucket: "quick" });
        track("session_started", { area: "range", goal: "standard", bucket: "quick", quick_start: true });
      }
    }
    setQuickPending(false);
    navigate({ to: "/practice", search: {}, replace: true });
  }, [start, run, puttingConfig, puttingStations, bagLoaded, profileLoaded, level, userBag, yardages, navigate]);

  // Shared session link (?shared=<code>, from /s/<code>): load it and start
  // it once. A session already in progress is kept, and the param is cleared
  // either way so a refresh doesn't start it again.
  const sharedHandled = useRef(false);
  const [sharedPending, setSharedPending] = useState(!!shared);
  useEffect(() => {
    if (!shared || sharedHandled.current) return;
    sharedHandled.current = true;
    const clearParam = () => {
      setSharedPending(false);
      navigate({ to: "/practice", search: {}, replace: true });
    };
    if (run || (puttingConfig && puttingStations.length > 0)) {
      toast("Finish or end the session you're in, then open the shared link again.");
      clearParam();
      return;
    }
    loadSharedSession(shared)
      .then((s) => {
        if (!s) { toast.error("That shared session isn't available."); return; }
        setDone(null);
        setRun({ blocks: s.blocks, index: 0, label: s.name, source: "shared", goal: "shared", shareCode: shared, sim: startSimMode(s.blocks) });
        track("session_started", { area: areaOfBlocks(s.blocks), goal: "shared", bucket: null });
        track("shared_session_started", { blocks: s.blocks.length, code: shared });
      })
      .catch(() => toast.error("Couldn't load the shared session. Check your connection and try again."))
      .finally(clearParam);
  }, [shared, run, puttingConfig, puttingStations, navigate]);

  const startFavorite = (fav: Favorite, source: RunSource) => {
    setDone(null);
    setRun({ blocks: drillsToBlocks(fav.session), index: 0, label: fav.name, source, goal: source, sourceId: fav.id, sim: startSimMode(fav.session) });
    track("session_started", { area: areaOfBlocks(drillsToBlocks(fav.session)), goal: source, bucket: null });
  };

  // ?usual=1 (Start menu): the most repeated session, once the data it
  // needs has loaded. A session in progress resumes instead. The param is
  // cleared either way so a refresh doesn't start it again.
  const usualHandled = useRef(false);
  const [usualPreview, setUsualPreview] = useState<Usual | null>(null);
  // Once the param is cleared, the next ?usual=1 (from the Start menu) can run again
  useEffect(() => { if (!usual) usualHandled.current = false; }, [usual]);
  useEffect(() => {
    if (!usual || usualHandled.current) return;
    const u = loadUsual();
    const busy = !!run || (!!puttingConfig && puttingStations.length > 0);
    if (!busy && u?.kind === "favorite" && !favoritesLoaded) return;
    if (!busy && u?.kind === "plan" && !(bagLoaded && profileLoaded)) return;
    // A plan runs with the plan and length it was last run with: set those
    // first, then start on the next pass once the plan has rebuilt.
    if (!busy && u?.kind === "plan" && ((u.plan && u.plan !== planKind) || (u.length && u.length !== length))) {
      if (u.plan) setPlanKind(u.plan);
      if (u.length) setLength(u.length);
      return;
    }
    usualHandled.current = true;
    navigate({ to: "/practice", search: {}, replace: true });
    if (busy) return;
    if (!u) { setAreaView("range"); return; }
    // Show the preview first (every block, balls, time, last and best);
    // Start in the sheet runs it, Not now leaves the golfer on that tab.
    if (u.kind === "plan") { setAreaView("range"); setUsualPreview(u); return; }
    const fav = favorites.find((f) => f.id === u.id);
    openSessions("picker");
    if (fav) {
      setUsualPreview(u);
    } else {
      toast("That session isn't saved anymore. Pick another one here.");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usual, favoritesLoaded, bagLoaded, profileLoaded, run, puttingConfig, puttingStations, planKind, length]);

  const finishRun = (blocksDone: number, doneIds?: string[], partial: Record<string, number> = {}) => {
    if (!run) return;
    clearActiveSession();
    // Checklist mode and ending early pass which blocks were finished.
    const finished = doneIds ? run.blocks.filter((b) => doneIds.includes(b.id)) : run.blocks.slice(0, blocksDone);
    // Balls hit in blocks ended early count too, along with their scores.
    const played = run.blocks.filter((b) => finished.includes(b) || partial[b.id] > 0);
    const hit = played.map((b) => (finished.includes(b) ? { ...b, balls: ballsIn(b, run.taps) } : { ...b, balls: partial[b.id] }));
    const balls = totalBalls(hit);
    const scores = scoredResults(played, run.taps, run.shots);
    const simRun = scores.some((b) => b.sim);
    const forYouRun = finished.some((b) => b.forYou);
    if (hit.length > 0) {
      const shortBalls = shortBallsOf(hit);
      const blockScores: SavedBlockScores | undefined = scores.length || shortBalls
        ? { ...(run.sourceId ? { source: run.sourceId } : {}), ...(simRun ? { mode: "sim" as const } : {}), blocks: scores, ...(shortBalls ? { shortBalls } : {}) }
        : undefined;
      const record = saveRangeSession(hit, finished.length, run.label, forYouRun ? FOR_YOU_BUCKET : "plan", blockScores);
      if (blockScores && scores.length) setScoreHistory((h) => [{ completedAt: record.completedAt, scores: blockScores }, ...h]);
      if (forYouRun) setForYouUsed(true);
      const kept: LastSession = {
        label: run.label, blocks: run.blocks, goal: run.goal ?? run.source, bucket: run.bucket, source: run.source, sourceId: run.sourceId, quiz: run.quiz, at: record.completedAt,
      };
      addRecentSession(user?.id, kept);
      saveLastSession(user?.id, kept);
      if (record.area === "range") setHistory((h) => [{ completedAt: record.completedAt, practiceAreas: record.practiceAreas }, ...h]);
      trackSessionCompleted({
        area: record.area ?? "range",
        goal: run.goal ?? run.source,
        bucket: run.bucket ?? null,
        total_balls: balls,
        time_minutes: record.filters.time,
        ...(scores.length ? { scored_blocks: scores.length, passed_blocks: scores.filter(passed).length } : {}),
        ...(simRun ? { sim_mode: 1 } : {}),
      });
      if (run.source === "shared") track("shared_session_completed", { blocks_done: finished.length, ...(run.shareCode ? { code: run.shareCode } : {}) });
    }
    const finalTest = run.blocks.find((b) => b.id === FINAL_TEST_ID);
    setDone({
      usedForYou: forYouRun,
      skippedTest: !!finalTest && !played.includes(finalTest),
      finalBefore: finalTest ? finalTestHistory(scoreHistory, finalTest.club) : null,
      blocks: run.blocks, blocksDone: finished.length, balls, label: run.label, source: run.source, focus: run.focus, scores,
    });
    setRun(null);
  };

  const trackSessionCompleted = (props: Record<string, string | number | null>) => {
    track("session_completed", props);
    if (priorSessions.current === 0) track("first_session_completed");
    if (priorSessions.current !== null) priorSessions.current += 1;
  };

  const discardRun = () => {
    clearActiveSession();
    setRun(null);
  };

  // Called by PuttingSessionView when the user finishes (whether all planned
  // stations were completed, or they ended early with something scored).
  const handlePuttingFinish = (results: StationResult[]) => {
    clearActiveSession();
    const config = puttingConfig!;
    const record = savePuttingSession(results, config);
    trackSessionCompleted({
      area: "putting",
      goal: record.filters.goal,
      bucket: record.filters.bucket,
      total_balls: record.totalBalls,
      time_minutes: record.filters.time,
    });
    setPuttingFinalResults(results);
    setPuttingCompletedRecord(record);
    const sum = summarizeSession(results);
    if (sum.attempts > 0) setPuttHistory((h) => [{ completedAt: record.completedAt, mode: config.mode, makes: sum.makes, attempts: sum.attempts }, ...h]);
  };

  // ── Completion screen (putting)
  if (puttingCompletedRecord && puttingFinalResults && puttingConfig) {
    return (
      <PuttingCompletionView
        record={puttingCompletedRecord}
        results={puttingFinalResults}
        config={puttingConfig}
        onNewSession={resetAll}
      />
    );
  }

  // ── Active putting session (not yet finished)
  if (puttingConfig && puttingStations.length > 0) {
    return (
      <PuttingSessionView
        config={puttingConfig}
        stations={puttingStations}
        results={puttingResults}
        currentSets={puttingCurrentSets}
        onProgress={(stations, results, currentSets) => {
          setPuttingStations(stations);
          setPuttingResults(results);
          setPuttingCurrentSets(currentSets);
        }}
        onFinish={handlePuttingFinish}
        onQuit={resetAll}
        startEnding={startEnding}
      />
    );
  }

  // ── Completion screen (range)
  if (done) {
    return (
      <RangeCompletionView
        done={done}
        moment={shareMoment({
          blocks: done.blocks,
          scores: done.scores,
          history: scoreHistory,
          // The count already includes this session
          first: done.balls > 0 && priorSessions.current === 1,
        })}
        onNewSession={() => {
          const area = areaOfBlocks(done.blocks);
          setDone(null);
          setPlanOpen(false);
          if (area === "chipping") navigate({ to: "/chipping" });
          else setAreaView(area);
        }}
        onFavoriteSaved={reloadFavorites}
      />
    );
  }

  // ── Active range session
  if (run) {
    const runTest = run.blocks.find((b) => b.id === FINAL_TEST_ID);
    return (
      <BlockSessionView
        blocks={run.blocks}
        index={run.index}
        onIndexChange={(i) => setRun((r) => (r ? { ...r, index: i } : r))}
        taps={run.taps}
        onTapsChange={(id, t) => setRun((r) => (r ? { ...r, taps: { ...r.taps, [id]: t } } : r))}
        sim={run.sim ?? startSimMode(run.blocks)}
        onSimChange={(on) => { saveSimMode(on); setRun((r) => (r ? { ...r, sim: on } : r)); }}
        shots={run.shots}
        onShotsChange={(id, list) => setRun((r) => (r ? { ...r, shots: { ...r.shots, [id]: list } } : r))}
        checked={run.checked}
        onCheckedChange={(ids) => setRun((r) => (r ? { ...r, checked: ids } : r))}
        onPickWedge={(i, club) => setRun((r) => (r ? { ...r, blocks: pickWedge(r.blocks, i, club) } : r))}
        finalHistory={runTest ? finalTestHistory(scoreHistory, runTest.club) : null}
        startMode={run.mode}
        onModeChange={(mode) => setRun((r) => (r?.mode ? { ...r, mode } : r))}
        startEnding={startEnding}
        onFinish={finishRun}
        onDiscard={discardRun}
      />
    );
  }

  // ── Quick start or shared session loading
  if (quickPending || sharedPending) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-6 w-6 rounded-full border-[2.5px] border-border border-t-primary animate-spin" />
      </div>
    );
  }

  // ── Putting green builder
  if (areaView === "putting") {
    return (
      <PuttingBuilder
        history={puttHistory}
        onQuiz={() => setQuizOpen(true)}
        onMyself={() => navigate({ to: "/custom-session", search: { add: "putt" } })}
        quiz={
          <ShortQuizSheet
            kind="putt"
            open={quizOpen && profileLoaded}
            onClose={() => setQuizOpen(false)}
            bag={userBag}
            handicap={handicap}
            onEdit={editQuiz}
            onStart={startPuttQuiz}
          />
        }
        onBack={() => { setQuizOpen(false); setAreaView("picker"); }}
        onGenerate={(config) => {
          track("session_started", { area: "putting", goal: `putting-${config.mode}`, bucket: String(config.ballCount) });
          setPuttingConfig(config);
          setPuttingStations(planStations(config));
          setPuttingResults([]);
          setPuttingCurrentSets([]);
          setPuttingFinalResults(null);
          setPuttingCompletedRecord(null);
        }}
      />
    );
  }

  const planBalls = totalBalls(plan);
  const planMinutes = estimateMinutes(plan);

  // My sessions and the Start menu's most repeated session: the same preview as
  // tests, built from what Start will actually run.
  const usualPreviewData = (): PreviewData | null => {
    const u = usualPreview;
    if (!u) return null;
    if (u.kind === "favorite") {
      const fav = favorites.find((f) => f.id === u.id);
      if (!fav) return null;
      const source: RunSource = fav.sessionInput === null ? "custom" : "saved";
      return sessionPreview(fav, "Favorite", loadRunMode(), scoreHistory, () => startFavorite(fav, source));
    }
    if (plan.length === 0) return null;
    const drills = blocksToDrills(plan);
    const info = PLANS.find((p) => p.value === plan_);
    return {
      eyebrow: MOST_RUN,
      title: isStandard ? (length === "quick" ? "Quick session" : "Full session") : info?.label ?? "Practice",
      sub: info?.blurb,
      facts: [
        { label: "Blocks", value: String(plan.length) },
        { label: "Balls", value: String(planBalls) },
        { label: "Scored", value: isStandard ? "Final test" : "None" },
        { label: "Time", value: minutesLabel(roughMinutes(drills)) },
      ],
      blocks: drills,
      onStart: startPlan,
    };
  };
  const lastPreviewData = (): PreviewData | null => {
    if (!lastPreview) return null;
    const drills = blocksToDrills(lastPreview.blocks);
    const scored = lastPreview.blocks.filter((b) => b.score).length;
    return {
      eyebrow: "Last session",
      title: lastPreview.label,
      sub: lastPreview.quiz ? `Focus: ${focusInfo(lastPreview.quiz.focus).label}` : undefined,
      facts: [
        { label: "Blocks", value: String(lastPreview.blocks.length) },
        { label: "Balls", value: String(totalBalls(lastPreview.blocks)) },
        { label: "Scored", value: scored ? `${scored} block${scored !== 1 ? "s" : ""}` : "None" },
        { label: "Time", value: minutesLabel(roughMinutes(drills)) },
      ],
      blocks: drills,
      simSwitch: drills.some(simReady),
      onStart: () => startLast(lastPreview),
    };
  };
  const last = !planOpen ? lastSession() : null;
  const openPlan = (kind: PlanKind) => {
    setPlanKind(kind);
    if (kind === "standard") setForYouOn(true);
    setBallsPick("plan");
    setPlanFromPicker(false);
    setPlanOpen(true);
  };
  // More options in the quiz: the Standard plan screen with Adjust open.
  // Built for you stays as the golfer left it.
  const openStandard = () => {
    setQuizOpen(false);
    setPlanKind("standard");
    setBallsPick("plan");
    setAdjustOpen(true);
    setPlanFromPicker(areaView === "picker");
    setPlanOpen(true);
    setAreaView("range");
    window.scrollTo(0, 0);
  };
  const toggleAddOn = (a: AddOn) =>
    setAddOns((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  // Preview rows grouped by section, in session order
  const sections: { name: string; blocks: PracticeBlock[] }[] = [];
  for (const b of plan) {
    const last = sections[sections.length - 1];
    if (last && last.name === b.section) last.blocks.push(b);
    else sections.push({ name: b.section, blocks: [b] });
  }

  const ADD_ONS: { value: AddOn; label: string; sub: string }[] = [
    { value: "control",   label: "Control",   sub: level === "learning" ? "Aim at new targets" : "Shape and height" },
    { value: "tee-shots", label: "Tee shots", sub: level === "learning" ? "Hybrid and driver" : "Driving iron and driver" },
  ];

  // Built for you (Pro, or once a week free), or the one Pro prompt for free users
  const forYouCard = (canForYou ? (
      focusPick || neglected ? (
        <div
          className={cn(
            "rounded-[22px] border p-4 transition-colors",
            !planOpen || forYouOn || focusPick?.focus === "putting" ? "border-gold-border bg-gold-bg" : "border-border bg-card",
          )}
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-gold type-label">
                <Sparkles className="h-3.5 w-3.5" /> Built for you
              </p>
              {freeForYou && (
                <p className="mt-1 text-[13px] text-muted-foreground">Your free one this week. Pro builds every session this way.</p>
              )}
              {focusPick && (
                <p className="mt-1.5 text-[15px] leading-snug text-foreground">{focusPick.reason}</p>
              )}
              {neglected && (
                <p className="mt-1.5 text-[15px] leading-snug text-foreground">
                  {neglected.line}
                  {length === "full" || addOns.includes(neglected.addOn)
                    ? ", and it's in today's session."
                    : forYouOn || !planOpen ? ". Added today." : "."}
                </p>
              )}
            </div>
            {hasForYou && planOpen && (
              <button
                type="button"
                onClick={() => setForYouOn((v) => !v)}
                aria-pressed={forYouOn}
                aria-label={forYouOn ? "Turn off Built for you" : "Turn on Built for you"}
                className={cn(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                  forYouOn ? "border-gold bg-gold text-white" : "border-muted-foreground/40",
                )}
              >
                {forYouOn && <Check className="h-4 w-4" />}
              </button>
            )}
          </div>
          {hasForYou && !planOpen && (
            <button
              type="button"
              onClick={() => openPlan("standard")}
              className="mt-3 mr-2 inline-flex h-10 items-center gap-1 rounded-full bg-primary px-4 type-chip text-primary-foreground active:opacity-90"
            >
              See the session <ChevronRight className="h-4 w-4" />
            </button>
          )}
          {focusPick?.focus === "putting" && (
            <button
              type="button"
              onClick={() => setAreaView("putting")}
              className="mt-3 inline-flex h-10 items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-bold text-primary-foreground active:opacity-90"
            >
              Go to Putting Green <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
      ) : !planOpen ? null : ( // the quiz doesn't read rounds, so no line under it
        <button
          type="button"
          onClick={() => navigate({ to: "/stats", search: { log: true } })}
          className="flex w-full items-center gap-2.5 rounded-[22px] border border-border bg-card p-4 text-left active:bg-muted"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-gold" />
          <span className="flex-1 text-[13px] leading-snug text-muted-foreground">
            Log a round in Stats and today's session gets built around it.
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      )
    ) : (
      <button
        type="button"
        onClick={() => openPro("Pro reads your last round and builds today's practice around it, plus Pro plans, trends, and more.")}
        className="flex w-full items-center gap-2.5 rounded-[22px] border border-gold-border bg-gold-bg p-4 text-left active:opacity-90"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-gold" />
        <span className="flex-1 text-[13px] leading-snug text-foreground">
          {!isPro && forYouUsed
            ? <>You used this week's free Built for you session. It's back Monday, or <span className="font-bold">Pro</span> builds every session from your last round.</>
            : focusPick
            ? <>{focusPick.stat}. <span className="font-bold">Pro</span> turns that into today's practice plan.</>
            : neglected
            ? <>{neglected.line}. <span className="font-bold">Pro</span> plans your sessions around what you've been skipping.</>
            : <><span className="font-bold">Pro</span> builds today's session around your last round.</>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-gold" />
      </button>
    ));

  // The quiz and its previews, on both the Practice tab and the range screen.
  const sheets = (
    <>
      <PreviewSheet data={usualPreviewData()} onClose={() => setUsualPreview(null)} />
      <PreviewSheet data={lastPreviewData()} onClose={() => setLastPreview(null)} />
      <QuizSheet
        open={quizOpen && bagLoaded && profileLoaded}
        onClose={() => setQuizOpen(false)}
        bag={userBag}
        yardages={yardages}
        handicap={handicap}
        cueLevel={level}
        askHandicap={noHandicap && !skippedHandicap()}
        onHandicap={answerHandicap}
        lastLabel={last?.label ?? null}
        onRunLast={() => { setQuizOpen(false); setLastPreview(last); }}
        onMore={openStandard}
        onEdit={editQuiz}
        onStart={startQuiz}
      />
    </>
  );

  // ── Practice tab
  if (areaView === "picker") {
    const savedCount = favoritesLoaded ? favorites.length : rememberedCount;
    // Runs kept on this phone before 2026-12-29 have no date, so the saved results fill in
    const newestRun = history.reduce<string | undefined>((at, h) => (!at || h.completedAt > at ? h.completedAt : at), undefined);
    const lastRunAt = savedCount > 0 || last ? last?.at ?? newestRun : undefined;
    return (
      <AreaPickerView
        onPick={setAreaView}
        onBuild={() => setQuizOpen(true)}
        savedCount={savedCount}
        lastRunAt={lastRunAt}
        onMySessions={() => openSessions("picker", savedCount === 0 && last ? "all" : "favorites")}
      >
        {sheets}
      </AreaPickerView>
    );
  }

  // Taking a star off keeps the session in All on this phone
  const unstar = async (fav: Favorite) => {
    if (!keepUnstarred(user?.id, fav)) {
      toast.error("This phone is out of space, so it stays a favorite.");
      return;
    }
    if (await deleteFavorite(fav.id)) {
      setFavorites((prev) => prev.filter((f) => f.id !== fav.id));
      toast("Star removed. It's still in All.", {
        action: {
          label: "Undo",
          onClick: () => { restoreFavorite(fav).then(reloadFavorites).catch(() => toast.error("Couldn't undo. Tap its star in All to add it back.")); },
        },
      });
    }
  };

  // ── My sessions
  if (areaView === "sessions") {
    const recent = loadRecentSessions(user?.id);
    return (
      <MySessionsView
        tab={sessionsTab}
        onTab={setSessionsTab}
        onBack={() => setAreaView(sessionsFrom)}
        saved={favorites}
        loaded={favoritesLoaded}
        recent={recent.length > 0 ? recent.filter(canRunKept) : last ? [last] : []}
        scoreHistory={scoreHistory}
        onRunSaved={(fav) => setUsualPreview({ kind: "favorite", id: fav.id, label: fav.name })}
        onRunRecent={setLastPreview}
        onDelete={(id) => deleteFavorite(id).then((gone) => { if (gone) forgetSession(user?.id, id); return reloadFavorites(); })}
        onUnstar={unstar}
        onShare={(fav) => shareBlocks(fav.name, drillsToBlocks(fav.session), "saved")}
        onRenamed={(id, name) => setFavorites((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)))}
        onStarred={(run, fav) => {
          linkSavedRun(user?.id, run.label, run.blocks, fav);
          setFavorites((prev) => [...prev, fav]);
        }}
      >
        {sheets}
      </MySessionsView>
    );
  }

  // ── Builder screen (driving range)
  return (
    <AppShell showBack onBack={() => {
      if (!planOpen || planFromPicker) setAreaView("picker");
      setPlanOpen(false);
      setPlanFromPicker(false);
    }}>
      <div className="pb-14 space-y-6">
        {!planOpen && (
          <div className="space-y-6">
            <div className="pt-2">
              <p className="text-muted-foreground type-label">Driving Range</p>
              <h1 className="mt-1.5 type-title">Today's session</h1>
            </div>

            <button
              type="button"
              onClick={() => setQuizOpen(true)}
              className="flex min-h-[76px] w-full items-center gap-3.5 rounded-[22px] bg-primary p-4 text-left shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white/10">
                <Plus className="h-5 w-5 text-white" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block type-card text-white">{BUILD_FOR_ME.label}</span>
                <span className="mt-1 block text-[13px] leading-snug text-white/70">Time or balls, clubs and focus</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-white/70" />
            </button>

            <NavCard compact Icon={Star} title={MY_SESSIONS.label} sub={MY_SESSIONS.sub} onClick={() => openSessions("range")} />

            {forYouCard}

            {/* Pro plans: fixed sessions, one free each week */}
            <div className="space-y-2">
              <p className="text-muted-foreground type-label">Pro plans</p>
              <div className="divide-y divide-border rounded-[22px] border border-border bg-card">
                {PLANS.filter((p) => p.pro).map((p) => {
                  const freeThisWeek = !isPro && p.value === freePlan;
                  const locked = !isPro && !freeThisWeek;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => {
                        if (locked) openPro(`${p.label} is a Pro plan. Pro adds Scoring day, Ball striking, Pre-round, and Play holes, plus sessions built from your rounds.`);
                        else openPlan(p.value);
                      }}
                      className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block type-item">{p.label}</span>
                        <span className="block text-[13px] leading-snug text-muted-foreground">{p.blurb}</span>
                      </span>
                      {freeThisWeek && <span className="shrink-0 rounded-full bg-gold-bg px-1.5 py-0.5 text-gold type-tag">Free this week</span>}
                      {locked
                        ? <Lock className="h-4 w-4 shrink-0 text-gold" />
                        : <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {planOpen && (
          <div className="space-y-6">
            {/* Heading */}
            <div className="pt-2">
              <p className="text-muted-foreground type-label">Driving Range</p>
              <h1 className="mt-1.5 type-title">{isStandard ? "Today's session" : PLANS.find((p) => p.value === plan_)?.label}</h1>
              <p className="mt-2 text-[15px] text-muted-foreground tabular-nums">
                {plan.length} blocks · {planBalls} balls · about {planMinutes} min
              </p>
              {!isStandard && (
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {PLANS.find((p) => p.value === plan_)?.blurb}
                  {!isPro && " Free this week. A different Pro plan opens up each Monday."}
                </p>
              )}
            </div>

            {isStandard && forYouCard}

            {/* Total balls: scales the blocks to match the golfer's bucket.
                Play holes is one ball per shot, so it has no total. */}
            {plan_ !== "play-holes" && (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <p className="text-muted-foreground type-label">Balls</p>
                <p className="text-[13px] text-muted-foreground">
                  <span className="font-stats text-[18px] tabular-nums text-primary">{planBalls}</span> in this session
                </p>
              </div>
              <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex w-max gap-2">
                  {([
                    { key: "plan", label: "Plan" },
                    ...(lastBalls ? [{ key: "last", label: `Last used · ${lastBalls}` }] : []),
                    ...BALL_TOTALS.map((n) => ({ key: n, label: String(n) })),
                    { key: "other", label: "Other" },
                  ] as { key: "plan" | "last" | "other" | number; label: string }[]).map((c) => {
                    const active = ballsPick === c.key;
                    const isLast = c.key === "last";
                    return (
                      <button
                        key={String(c.key)}
                        type="button"
                        onClick={() => setBallsPick(c.key)}
                        aria-pressed={active}
                        className={cn(
                          "inline-flex h-10 min-w-[48px] items-center justify-center rounded-full border px-4 type-chip tabular-nums transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : isLast
                            ? "border-primary bg-primary/5 text-primary active:bg-primary/10"
                            : "border-border bg-card text-foreground active:bg-muted",
                        )}
                      >
                        {isLast && <RotateCcw className="mr-1.5 h-3.5 w-3.5" />}
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {ballsPick === "other" && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={MIN_TARGET_BALLS}
                    max={MAX_TARGET_BALLS}
                    autoFocus
                    placeholder={`${MIN_TARGET_BALLS} to ${MAX_TARGET_BALLS}`}
                    value={ballsOtherStr}
                    onChange={(e) => setBallsOtherStr(e.target.value)}
                    className="h-11 w-28 rounded-[14px] border border-border bg-background px-4 text-[15px] font-semibold tabular-nums outline-none focus:border-primary"
                  />
                  <span className="text-[13px] text-muted-foreground">
                    {ballsOtherStr && otherBalls === null ? `Pick ${MIN_TARGET_BALLS} to ${MAX_TARGET_BALLS}` : "balls"}
                  </span>
                </div>
              )}
              <p className="text-[13px] text-muted-foreground">
                {targetBalls
                  ? "Drills stay at 12 balls or less. Bigger buckets add blocks with nearby clubs."
                  : "Using the plan's ball counts. Pick your bucket size to match it."}
              </p>
            </div>
            )}

            {/* Adjust: length, add-ons and level, closed by default so the
                screen shows the plan, the balls and Start. */}
            <div className="rounded-[22px] border border-border bg-card">
              <button
                type="button"
                onClick={() => setAdjustOpen((o) => !o)}
                aria-expanded={adjustOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
              >
                <span className="min-w-0">
                  <span className="block type-item">Adjust</span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {[
                      isStandard ? (length === "full" ? "Full session" : "Quick") : null,
                      ...(isStandard && length === "quick" ? ADD_ONS.filter((a) => addOns.includes(a.value)).map((a) => a.label) : []),
                      level === "learning" ? "Learning" : "Experienced",
                    ].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200", adjustOpen && "rotate-180")} />
              </button>
              {adjustOpen && (
                <div className="space-y-5 border-t border-border px-4 pb-4 pt-4">
                {/* Length (Standard only; Pro plans are fixed) */}
                {isStandard && (
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: "quick" as const, label: "Quick", sub: targetBalls ? "Fewer blocks" : `About ${quickMinutes} min` },
                    { value: "full" as const,  label: "Full session", sub: targetBalls ? "More blocks" : `About ${fullMinutes} min` },
                  ]).map((opt) => {
                    const active = length === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLength(opt.value)}
                        aria-pressed={active}
                        className={cn(
                          "rounded-[14px] border px-4 py-4 text-left transition-colors",
                          active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card active:bg-muted",
                        )}
                      >
                        <p className="type-item">{opt.label}</p>
                        <p className={cn("mt-0.5 text-[13px]", active ? "text-primary-foreground/75" : "text-muted-foreground")}>{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>

                )}

                {/* Add-ons (Full already includes both) */}
                {isStandard && length === "quick" && (
                  <div className="space-y-2">
                    <p className="text-muted-foreground type-label">Add on</p>
                    <div className="grid grid-cols-2 gap-2">
                      {ADD_ONS.map((a) => {
                        const active = addOns.includes(a.value);
                        return (
                          <button
                            key={a.value}
                            type="button"
                            onClick={() => toggleAddOn(a.value)}
                            aria-pressed={active}
                            className={cn(
                              "flex items-start gap-2 rounded-[14px] border px-3.5 py-3 text-left transition-colors",
                              active ? "border-primary bg-primary/5" : "border-border bg-card active:bg-muted",
                            )}
                          >
                            <span
                              className={cn(
                                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2",
                                active ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40",
                              )}
                              aria-hidden
                            >
                              {active ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3 text-muted-foreground" />}
                            </span>
                            <span className="min-w-0">
                              <span className="block type-item leading-tight">{a.label}</span>
                              <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{a.sub}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Level: changes the cues and tips, not the screen */}
                <div className="space-y-2">
                  <p className="text-muted-foreground type-label">Your level</p>
                  <div className="inline-flex rounded-full border border-border bg-card p-0.5">
                    {(["learning", "experienced"] as const).map((l) => {
                      const active = level === l;
                      return (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setLevelOverride(l)}
                          aria-pressed={active}
                          className={cn(
                            "h-10 rounded-full px-5 type-chip transition-colors",
                            active ? "bg-primary text-primary-foreground" : "text-muted-foreground active:bg-muted",
                          )}
                        >
                          {l === "learning" ? "Learning" : "Experienced"}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[13px] text-muted-foreground">
                    {level === "learning" ? "Simple cues in plain words." : "Targets and shot work for a steady swing."}
                  </p>
                </div>
                </div>
              )}
            </div>

            {/* Preview */}
            <div className="rounded-[22px] border border-border bg-card px-4 py-3">
              {bagLoaded && userBag.length === 0 && (
                <button
                  type="button"
                  onClick={() => navigate({ to: "/profile", search: { view: "bag" } })}
                  className="mb-2 w-full rounded-[14px] bg-muted px-3 py-2 text-left text-[13px] text-muted-foreground active:opacity-80"
                >
                  Add your clubs in Profile so sessions use your bag.
                </button>
              )}
              {sections.map((s, si) => (
                <div key={`${s.name}-${si}`} className={cn(si > 0 && "mt-3")}>
                  <p className="text-gold type-label">{s.name}</p>
                  <ul className="mt-1">
                    {s.blocks.map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-3 py-1.5">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-[15px] font-semibold">
                            <span className="truncate">{b.wedges?.length ? "Wedge" : b.club}</span>
                            {b.forYou && <Sparkles className="h-3 w-3 shrink-0 text-gold" aria-label="Built for you" />}
                          </span>
                          <span className="block truncate text-[13px] text-muted-foreground">{b.cue}</span>
                        </span>
                        <span className="shrink-0 font-stats text-[18px] tabular-nums text-muted-foreground">{b.balls}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {planOpen && (
        <StartBar>
          <Button
            size="lg"
            disabled={plan.length === 0}
            onClick={startPlan}
            className="h-14 w-full rounded-[14px] type-button"
          >
            <span>Start · {planBalls} <span className="text-[12px]">balls</span></span>
          </Button>
        </StartBar>
      )}

      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
        reason={proText || undefined}
      />
      {sheets}
    </AppShell>
  );
}

// ─── Completion screen (range) ───────────────────────────────────────────────

function RangeCompletionView({
  done,
  moment,
  onNewSession,
  onFavoriteSaved,
}: {
  done: DoneState;
  moment: ShareMoment | null; // something to show off: the Share card moves up
  onNewSession: () => void;
  onFavoriteSaved: () => void;
}) {
  const navigate = useNavigate();
  const { isPro, user } = useAuth();
  const name = loadProfileName();
  const blocksTotal = done.blocks.length - (done.skippedTest ? 1 : 0);
  const finishedAll = done.blocksDone === blocksTotal;
  const finalTest = done.scores.find((b) => b.final && b.hits + b.misses >= b.balls);
  const usedForYou = done.usedForYou;

  const [saveOpen, setSaveOpen] = useState(false);
  const [proReason, setProReason] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Free account at its saved limit tapped Save: one small line, no pop-up.
  const [limitNote, setLimitNote] = useState(false);
  // Everything but a session that is already saved can be saved.
  const canSave = done.source === "plan" || done.source === "shared" || done.source === "unsaved";
  // Loading starts with the screen, so a tap on Save rarely has to wait.
  const [favsLoading] = useState<Promise<Favorite[]>>(() => loadFavoritesAsync().catch(() => []));

  const handleSaveClick = async () => {
    const favs = await favsLoading;
    if (!isPro && isAtFreeLimit(favs)) {
      setLimitNote(true);
      return;
    }
    setSaveOpen(true);
  };

  return (
    <AppShell>
      <div className="flex flex-col items-center pt-10 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <Trophy className="h-10 w-10" />
        </div>

        <p className="mt-6 text-muted-foreground type-label">
          {finishedAll ? "Session complete" : "Session saved"}
        </p>
        <h1 className="mt-2 type-hero">
          Nice work,<br />{name || "champ"}
        </h1>

        <p className="mt-8 font-stats text-[88px] leading-none tabular-nums text-primary">{done.balls}</p>
        <p className="mt-1 text-muted-foreground type-label">balls hit</p>
        <p className="mt-3 text-[15px] text-muted-foreground tabular-nums">
          {done.blocksDone} of {blocksTotal} blocks
        </p>

        {done.scores.length > 0 && (
          <div className="mt-6 w-full rounded-2xl border border-border bg-card px-4 py-4 text-left">
            <p className="type-card">{passLine(done.scores)}</p>
            <p className="mt-1 type-item tabular-nums text-primary">{scoredShotsLine(done.scores)}</p>
            {finalTest && (
              <p className="mt-0.5 text-[13px] font-semibold tabular-nums text-muted-foreground">
                {!done.finalBefore
                  ? "First final test. This is the one to beat."
                  : finalTest.hits > done.finalBefore.best
                    ? `New best on the final test. Your old best was ${done.finalBefore.best} of ${finalTest.balls}.`
                    : `Final test: last time ${done.finalBefore.last} of ${finalTest.balls}, best ${done.finalBefore.best} of ${finalTest.balls}`}
              </p>
            )}
            {holedLine(done.scores) && (
              <p className="mt-0.5 type-item tabular-nums text-primary">{holedLine(done.scores)}</p>
            )}
            <ul className="mt-3 divide-y divide-border">
              {done.scores.map((b, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate type-item">{b.club}</p>
                    <p className="truncate text-[13px] text-muted-foreground">{b.target || b.cue}</p>
                  </div>
                  <p className="shrink-0 type-item tabular-nums">{b.hits} of {ballsPlayed(b)}</p>
                  <span
                    className={cn(
                      "w-[64px] shrink-0 rounded-full py-1 text-center type-chip",
                      passed(b) ? "bg-primary text-primary-foreground"
                        : endedEarly(b) ? "bg-muted text-muted-foreground"
                        : "bg-destructive/10 text-destructive",
                    )}
                  >
                    {passed(b) ? "Pass" : endedEarly(b) ? "Ended" : "Miss"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[13px] text-muted-foreground">Pass marks: {done.scores.map((b) => `${b.need} of ${b.balls}`).join(", ")}</p>
          </div>
        )}

        {/* Sim mode: where the misses went across the logged balls */}
        <SimReport shots={allSimShots(done.scores)} scoredBalls={ballsScored(done.scores)} />

        {done.focus && usedForYou && (
          <p className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-gold-border bg-gold-bg px-3 py-1.5 text-[13px] font-semibold text-gold">
            <Sparkles className="h-3.5 w-3.5" /> Built for you: extra {FOCUS_LABEL[done.focus]}
          </p>
        )}

        {moment && <ShareCard moment={moment} onShare={() => shareBlocks(done.label, done.blocks, "done")} className="mt-6" />}

        <VerifyEmailCard className="mt-8" />

        <div className="mt-8 w-full space-y-3">
          <Button
            onClick={onNewSession}
            className="h-14 w-full rounded-[14px]"
          >
            New Session
          </Button>

          {canSave && (saved ? (
            <div className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-card px-4 py-4 text-primary type-button">
              <BookmarkCheck className="h-4 w-4" />
              Saved
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSaveClick}
              className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-card px-4 py-4 text-muted-foreground transition type-button"
            >
              <Bookmark className="h-4 w-4" />
              Save to Favorites
            </button>
          ))}
          {limitNote && !isPro && (
            <p className="text-center text-[13px] leading-snug text-muted-foreground">
              Free accounts keep {FREE_LIMIT} favorite.{" "}
              <button
                type="button"
                onClick={() => setProReason("Go Pro to save as many sessions as you want.")}
                className="font-bold text-gold"
              >
                Go Pro to save more
              </button>
              .
            </p>
          )}

          {!moment && <ShareCard moment={null} onShare={() => shareBlocks(done.label, done.blocks, "done")} />}

          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="h-12 w-full rounded-[14px] border border-border bg-muted px-4 text-muted-foreground transition active:bg-muted/80 type-button"
          >
            Back to Home
          </button>
        </div>

        {!isPro && (
          <button
            type="button"
            onClick={() => setProReason("Pro reads your last round and builds your next practice session around it.")}
            className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-semibold text-gold active:opacity-80"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {usedForYou ? "That was your free Built for you session this week. Pro builds every one." : "Pro builds your next session from your last round"}
          </button>
        )}
      </div>

      <SaveSessionDialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        name={savedName(done.label, done.source)}
        blocks={done.blocks}
        onSaved={(fav) => {
          linkSavedRun(user?.id, done.label, done.blocks, fav);
          setSaved(true);
          onFavoriteSaved();
        }}
      />

      <ProModal
        open={proReason !== null}
        onClose={() => setProReason(null)}
        reason={proReason ?? undefined}
      />
    </AppShell>
  );
}

// ─── Practice tab ────────────────────────────────────────────────────────────

function AreaPickerView({ onPick, onBuild, savedCount, lastRunAt, onMySessions, children }: {
  onPick: (area: "range" | "putting") => void;
  onBuild: () => void; // opens the range quiz
  savedCount: number;
  lastRunAt?: string; // when the newest range run was finished
  onMySessions: () => void;
  children: React.ReactNode; // the quiz and preview sheets
}) {
  const navigate = useNavigate();
  const { isPro } = useAuth();
  const [randomLocked, setRandomLocked] = useState(false);
  const buildMyself = () => navigate({ to: "/custom-session" });

  // "3 favorites, last run yesterday", with whichever part there is
  const lastRun = lastRunAt && `last run ${dayInLine(lastRunAt)}`;
  const mineLine = savedCount > 0
    ? `${savedCount} ${savedCount === 1 ? "favorite" : "favorites"}${lastRun ? `, ${lastRun}` : ""}`
    : lastRun ? `L${lastRun.slice(1)}` : "Your favorites and recent sessions";

  const openArea: Record<PracticeCardKey, () => void> = {
    range: () => onPick("range"),
    putting: () => onPick("putting"),
    chipping: () => navigate({ to: "/chipping" }),
    test: () => navigate({ to: "/tests" }),
  };

  return (
    <AppShell>
      <div className="pb-16">
        <h1 className="pt-2 type-title">Practice</h1>

        {/* The two ways to build a session, always here whatever is saved */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          {[
            { ...BUILD_FOR_ME, tour: "practice-build range-quiz", onClick: onBuild },
            { ...BUILD_MYSELF, tour: "practice-build", onClick: buildMyself },
          ].map(({ label, sub, tour, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              data-tour={tour}
              className="flex min-w-0 flex-col rounded-[22px] bg-primary p-4 text-left shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)]"
            >
              <span className="text-balance type-card text-white">{label}</span>
              <span className="mt-1 text-[13px] leading-snug text-white/70">{sub}</span>
              <span className="mt-auto flex items-center gap-1 pt-4 type-button text-white">
                Start <ChevronRight className="h-5 w-5" />
              </span>
            </button>
          ))}
        </div>

        {/* One slim bar: favorite and recent sessions live on their own screen */}
        <button
          type="button"
          onClick={onMySessions}
          className={cn("mt-2.5 flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left active:bg-muted", CARD_SURFACE)}
        >
          <IconTile Icon={Star} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block type-card-sm">{MY_SESSIONS.label}</span>
            <span className={cn("mt-0.5 block truncate tabular-nums", CARD_SUB)}>{mineLine}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        <h2 className="mt-7 text-muted-foreground type-label">Practice areas</h2>
        <div className="mt-2.5 grid auto-rows-fr grid-cols-2 gap-2.5">
          {PRACTICE_CARDS.map(({ key, Icon, label, sub }) => (
            <button
              key={key}
              type="button"
              onClick={openArea[key]}
              className={cn("flex min-w-0 flex-col items-start p-4 text-left active:bg-muted", CARD_SURFACE)}
            >
              <IconTile Icon={Icon} size="sm" />
              <span className="mt-3 type-card-sm">{label}</span>
              <span className={cn("mt-1", CARD_SUB)}>{sub}</span>
            </button>
          ))}
        </div>

        <h2 className="mt-7 text-muted-foreground type-label">More ways to practice</h2>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {[
            // Free accounts get the Pro modal on tap
            { label: "Random practice", sub: "Like the course", onClick: () => (isPro ? navigate({ to: "/play" }) : setRandomLocked(true)) },
            { label: "Range games", sub: "Closest to pin", onClick: () => navigate({ to: "/games" }) },
          ].map(({ label, sub, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className={cn("flex min-w-0 flex-col items-start px-4 py-3 text-left active:bg-muted", CARD_SURFACE)}
            >
              <span className="type-card-sm">{label}</span>
              <span className={cn("mt-0.5", CARD_SUB)}>{sub}</span>
            </button>
          ))}
        </div>

        {/* Tools: small quiet pills. A new feature starts here and earns a big
            card only if most golfers need it in their first week. */}
        <h2 className="mt-7 text-muted-foreground type-label">Tools</h2>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {([
            { to: "/dial-in", Icon: Ruler, label: "Dial in" },
            { to: "/round-warmup", Icon: Flame, label: "Warm up" },
          ] as const).map(({ to, Icon, label }) => (
            <Link
              key={to}
              to={to}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-border bg-card px-4 active:bg-muted"
            >
              <Icon className="h-4 w-4 text-primary" />
              <span className="type-item">{label}</span>
            </Link>
          ))}
        </div>

        {/* Admin only; draws nothing for everyone else */}
        <div className="mt-2.5"><LibraryLink /></div>
      </div>

      <ProModal
        open={randomLocked}
        onClose={() => setRandomLocked(false)}
        feature="Random Practice"
        reason="Random Practice is a Pro feature. Upgrade to unlock it and the full Range Rat experience."
      />
      {children}
    </AppShell>
  );
}

// ─── Putting builder: mode, balls per set, time ──────────────────────────────

const PUTT_BALL_PRESETS = [3, 6, 9];

interface PuttRun { completedAt: string; mode: string; makes: number; attempts: number }

// "Last: 18 of 30 · Best: 22 of 30" for one putting mode, like the Last and
// Best line on saved session cards. Best is the highest share of putts that
// counted, since sessions can run different lengths.
function puttLastBest(history: PuttRun[], mode: string): string | null {
  const runs = history.filter((r) => r.mode === mode);
  if (runs.length === 0) return null;
  const last = runs[0];
  const best = runs.reduce((b, r) => (r.makes / r.attempts > b.makes / b.attempts ? r : b), runs[0]);
  const line = `Last: ${last.makes} of ${last.attempts}`;
  return runs.length > 1 ? `${line} · Best: ${best.makes} of ${best.attempts}` : line;
}

function PuttingBuilder({
  history,
  onQuiz,
  onMyself,
  quiz,
  onBack,
  onGenerate,
}: {
  history: PuttRun[];
  onQuiz: () => void;
  onMyself: () => void;
  quiz: React.ReactNode; // the quiz pop up
  onBack: () => void;
  onGenerate: (config: PuttingSessionConfig) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [mode, setMode] = useState<PuttingMode | null>(null);
  const [ballsStr, setBallsStr] = useState("6");
  const [time, setTime] = useState<TimeAvailable | "unlimited" | null>(null);

  const ballCount = (() => { const n = parseInt(ballsStr); return n > 0 ? n : null; })();
  const canGenerate = mode !== null && ballCount !== null && time !== null;

  const missingSteps = [
    mode === null && "a practice mode",
    ballCount === null && "balls per set",
    time === null && "time",
  ].filter(Boolean) as string[];
  const missingHint = missingSteps.length > 0
    ? `Pick ${missingSteps.length === 1 ? missingSteps[0] : `${missingSteps.slice(0, -1).join(", ")} and ${missingSteps[missingSteps.length - 1]}`} to continue`
    : null;

  const generate = () => {
    if (!canGenerate || !mode || ballCount === null || time === null) return;
    onGenerate({ mode, ballCount, time });
  };

  return (
    <AppShell showBack onBack={onBack}>
      <div className="pb-20 space-y-7">
        <div className="pt-2 pb-2">
          <p className="text-muted-foreground type-label">Putting Green</p>
          <h1 className="mt-1.5 type-title">Build your practice</h1>
        </div>

        <div className="space-y-2.5">
          <BuildCards onForMe={onQuiz} onMyself={onMyself} forMeSub="Three questions, done" />
          <MoreOptionsRow sub="Short, medium, long and mixed stations" open={moreOpen} onToggle={() => setMoreOpen((o) => !o)} />
        </div>

        {moreOpen && (
        <>
        <div>
          <p className="text-[15px] text-muted-foreground tabular-nums">
            {mode ? PUTTING_MODES.find((m) => m.value === mode)?.label : "– mode"} · {ballCount ? `${ballCount} balls/set` : "– balls"} · {time === "unlimited" ? "No limit" : time ? `${time} min` : "– min"}
          </p>
        </div>

        {/* Mode picker: isolated focus modes vs full structured workouts */}
        <div className="space-y-2">
          <p className="text-muted-foreground type-label">Focus on One Range</p>
          <div className="space-y-2">
            {PUTTING_MODES.filter((m) => ["short", "medium", "long"].includes(m.value)).map((m) => {
              const active = mode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(m.value)}
                  className={cn(
                    "w-full rounded-[14px] border px-4 py-3.5 text-left transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card active:bg-muted",
                  )}
                >
                  <p className="type-item">{m.label}</p>
                  <p className={cn("mt-0.5 text-[13px]", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
                    {m.blurb}
                  </p>
                  {puttLastBest(history, m.value) && (
                    <p className={cn("mt-1 text-[13px] font-semibold tabular-nums", active ? "text-primary-foreground" : "text-foreground")}>
                      {puttLastBest(history, m.value)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          <p className="pt-3 text-muted-foreground type-label">Full Workout</p>
          <div className="space-y-2">
            {PUTTING_MODES.filter((m) => ["mixed", "complete"].includes(m.value)).map((m) => {
              const active = mode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(m.value)}
                  className={cn(
                    "w-full rounded-[14px] border-2 px-4 py-3.5 text-left transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-primary/25 bg-primary/5 active:bg-primary/10",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Trophy className={cn("h-4 w-4 shrink-0", active ? "text-primary-foreground" : "text-primary")} />
                    <p className="type-item">{m.label}</p>
                  </div>
                  <p className={cn("mt-0.5 text-[13px]", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
                    {m.blurb}
                  </p>
                  {puttLastBest(history, m.value) && (
                    <p className={cn("mt-1 text-[13px] font-semibold tabular-nums", active ? "text-primary-foreground" : "text-foreground")}>
                      {puttLastBest(history, m.value)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Balls per set */}
        <div className="space-y-2">
          <p className="text-muted-foreground type-label">Balls per set</p>
          <div className="flex flex-wrap gap-2">
            {PUTT_BALL_PRESETS.map((n) => {
              const active = ballsStr === String(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBallsStr(String(n))}
                  className={cn(
                    "min-h-[52px] rounded-full border px-5 text-[15px] font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted/60 text-foreground active:bg-muted",
                  )}
                >
                  {n} balls
                </button>
              );
            })}
            <div className="flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-2">
              <input
                type="number"
                inputMode="numeric"
                value={PUTT_BALL_PRESETS.includes(parseInt(ballsStr)) ? "" : ballsStr}
                onChange={(e) => setBallsStr(e.target.value)}
                placeholder="Custom"
                min={1}
                max={30}
                className="w-16 bg-transparent text-[15px] font-bold outline-none placeholder:font-semibold placeholder:text-muted-foreground"
              />
            </div>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Every set at a station uses this many balls. {SETS_PER_STATION} sets per station, each one scored.
          </p>
        </div>

        {/* Time available */}
        <div className="space-y-2">
          <p className="text-muted-foreground type-label">Time available</p>
          <div className="flex flex-wrap gap-2">
            {TIMES.map((t) => {
              const active = time === t;
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTime(t)}
                  className={cn(
                    "min-h-[52px] rounded-full border px-4 text-[15px] font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-muted/60 text-foreground active:bg-muted",
                  )}
                >
                  {t} min
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={time === "unlimited"}
              onClick={() => setTime("unlimited")}
              className={cn(
                "min-h-[52px] rounded-full border px-4 text-[15px] font-semibold transition-colors",
                time === "unlimited"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-muted/60 text-foreground active:bg-muted",
              )}
            >
              ∞ No limit
            </button>
          </div>
          <p className="text-[13px] text-muted-foreground">
            {time === "unlimited"
              ? "Cycles through every station. Finish whenever you want, and everything scored counts."
              : `Time sets how many stations you'll get through, about ${MINUTES_PER_STATION} minutes each.`}
          </p>
        </div>
        </>
        )}
      </div>

      {moreOpen && <StartBar>
        {!canGenerate && missingHint && (
          <p className="mb-2 text-center text-[13px] font-medium text-muted-foreground">{missingHint}</p>
        )}
        <Button
          size="lg"
          disabled={!canGenerate}
          onClick={generate}
          className="h-14 w-full rounded-[14px] active:opacity-90 transition-opacity type-button"
        >
          Start Putting Practice
        </Button>
      </StartBar>}
      {quiz}
    </AppShell>
  );
}

// ─── Putting completion: per-station breakdown + overall ────────────────────

function PuttingCompletionView({
  record,
  results,
  config,
  onNewSession,
}: {
  record: SavedSession;
  results: StationResult[];
  config: PuttingSessionConfig;
  onNewSession: () => void;
}) {
  const navigate = useNavigate();
  const name = loadProfileName();
  const overall = summarizeSession(results);
  const modeLabel = PUTTING_MODES.find((m) => m.value === config.mode)?.label ?? "Putting";
  // Short and medium putts count makes; long putts count finishing inside
  // 3 ft, so they get their own line instead of being called holed.
  const holed = summarizeSession(results.filter((r) => r.category !== "long"));
  const lagged = summarizeSession(results.filter((r) => r.category === "long"));

  return (
    <AppShell>
      <div className="flex flex-col items-center pt-10 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <Trophy className="h-12 w-12" />
        </div>

        <p className="mt-6 text-muted-foreground type-label">
          {modeLabel} Complete
        </p>
        <h1 className="mt-2 type-hero">
          Rolled It,<br />{name || "champ"}
        </h1>

        {holed.attempts > 0 && (
          <p className="mt-6 font-stats text-[34px] leading-tight">
            Holed {holed.makes} of {holed.attempts}
          </p>
        )}
        {lagged.attempts > 0 && (
          <p className={cn("font-stats leading-tight", holed.attempts > 0 ? "mt-1 text-[22px] text-muted-foreground" : "mt-6 text-[34px]")}>
            Inside {LONG_TARGET_FT} ft {lagged.makes} of {lagged.attempts}
          </p>
        )}

        {/* Per-station breakdown */}
        <div className="mt-8 w-full space-y-2">
          {results.map((r, i) => {
            const s = summarizeStation(r.sets);
            return (
              <div key={i} className="rounded-[22px] border border-border bg-card px-4 py-3 flex items-center gap-3">
                <div className="min-w-0 flex-1 text-left">
                  <p className="text-muted-foreground type-label">
                    {categoryLabel(r.category)}
                  </p>
                  <p className="font-stats text-[22px] leading-none">{r.minFt}-{r.maxFt} ft</p>
                </div>
                <div className="text-right">
                  <p className="font-stats text-[22px] tabular-nums text-primary">{s.makes}/{s.attempts}</p>
                  <p className="text-[13px] font-bold text-muted-foreground">{s.pct}%</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Overall */}
        <div className="mt-4 w-full rounded-2xl border border-border bg-card p-5 text-left">
          <p className="text-muted-foreground type-label">Overall</p>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
            <Stat label={lagged.attempts > 0 ? "Counted" : "Holed"} value={`${overall.makes}/${overall.attempts}`} />
            <Stat label="Percentage" value={`${overall.pct}%`} />
            <Stat label="Stations" value={String(results.length)} serif />
            <Stat label="Balls Hit" value={String(record.totalBalls)} serif />
          </div>
        </div>

        <VerifyEmailCard className="mt-8" />

        <div className="mt-8 w-full space-y-3">
          <Button
            onClick={onNewSession}
            className="h-14 w-full rounded-[14px]"
          >
            New Session
          </Button>
          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="h-12 w-full rounded-[14px] border border-border bg-muted px-4 text-muted-foreground transition active:bg-muted/80 type-button"
          >
            Back to Home
          </button>
        </div>
      </div>
    </AppShell>
  );
}

// ─── My sessions ─────────────────────────────────────────────────────────────

type SessionsTab = "favorites" | "all";

const START_PILL = "shrink-0 rounded-full bg-primary px-4 py-2 text-primary-foreground type-chip";

// "35 min · 42 balls"
const sizeLine = (drills: Favorite["session"]) => `${roughMinutes(drills)} min · ${ballsInSession(drills)} balls`;

// Today, Yesterday, or "Dec 20", in the phone's own time zone
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  now.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// The same, inside a sentence: today, yesterday, or "Dec 20"
const dayInLine = (iso: string) => dayLabel(iso).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase());

// Sessions from the builder or a link already have a real name; the rest get
// the day they were run.
function savedName(label: string, source: RunSource, at = new Date().toISOString()): string {
  if (source !== "plan" && source !== "shared") return label;
  return `${label} · ${new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric" })}`;
}

// Favorites: every saved session (the favorites table). All: those plus the
// last sessions on this phone, newest first. A star adds or takes away a
// favorite. Free accounts keep FREE_LIMIT; running and sharing are never capped.
function MySessionsView({ tab, onTab, onBack, saved, loaded, recent, scoreHistory, onRunSaved, onRunRecent, onDelete, onUnstar, onShare, onRenamed, onStarred, children }: {
  tab: SessionsTab;
  onTab: (tab: SessionsTab) => void;
  onBack: () => void;
  saved: Favorite[];
  loaded: boolean;
  recent: LastSession[];
  scoreHistory: ScoreHistory;
  onRunSaved: (fav: Favorite) => void;
  onRunRecent: (run: LastSession) => void;
  onDelete: (id: string) => void;
  onUnstar: (fav: Favorite) => Promise<void>;
  onShare: (fav: Favorite) => void;
  onRenamed: (id: string, name: string) => void;
  onStarred: (run: LastSession, fav: Favorite) => void;
  children: React.ReactNode; // the preview sheets
}) {
  const navigate = useNavigate();
  const { isPro } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Free account at its limit tapped a star: one small line under that card
  const [limitAt, setLimitAt] = useState<string | null>(null);
  const [proOpen, setProOpen] = useState(false);

  const time = (at?: string | number) => (at ? new Date(at).getTime() : 0);
  const favorites = saved
    .map((fav) => ({ key: fav.id, fav, ran: recent.find((run) => run.sourceId === fav.id)?.at }))
    .sort((a, b) => time(b.fav.createdAt) - time(a.fav.createdAt));
  const runs = recent
    .filter((run) => !saved.some((f) => f.id === run.sourceId))
    .map((run) => ({ key: run.sourceId ?? `${run.at}-${run.label}`, run }));
  const all = [
    ...favorites.map((entry) => ({ ...entry, at: Math.max(time(entry.fav.createdAt), time(entry.ran)) })),
    ...runs.map((entry) => ({ ...entry, at: time(entry.run.at) })),
  ].sort((a, b) => b.at - a.at);

  const star = async (key: string, run: LastSession) => {
    if (busy) return;
    if (!isPro && isAtFreeLimit(saved)) { setLimitAt(key); return; }
    setBusy(true);
    try {
      // One tap: it gets its own name, and Rename is in the menu
      const name = run.sourceId ? run.label : savedName(run.label, run.source, run.at);
      onStarred(run, await saveCustomSessionAsync(name, blocksToDrills(run.blocks), run.sourceId));
      toast.success("Added to Favorites.");
    } catch {
      toast.error("Couldn't add it to Favorites. Check your connection and try again.");
    }
    setBusy(false);
  };
  const unstar = async (fav: Favorite) => {
    if (busy) return;
    setBusy(true);
    await onUnstar(fav);
    setLimitAt(null);
    setBusy(false);
  };

  const starButton = (name: string, on: boolean, onClick: () => void) => (
    <button
      type="button"
      aria-label={on ? `Remove ${name} from Favorites` : `Add ${name} to Favorites`}
      aria-pressed={on}
      disabled={!loaded || busy}
      onClick={onClick}
      className="-ml-2.5 -mr-1 shrink-0 self-start rounded-full p-2.5 text-primary active:bg-muted"
    >
      <Star className={cn("h-5 w-5", on && "fill-current")} />
    </button>
  );

  const favCard = ({ fav, ran }: { fav: Favorite; ran?: string }) => (
    <div key={fav.id} className={cn("px-4 py-3", CARD_SURFACE)}>
      {renaming === fav.id ? (
        <RenameField fav={fav} onDone={() => setRenaming(null)} onRenamed={(name) => onRenamed(fav.id, name)} />
      ) : (
        <div className="flex items-center gap-1">
          {starButton(fav.name, true, () => unstar(fav))}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 break-words type-card-sm">{fav.name}</p>
            <p className={cn("mt-0.5 tabular-nums", CARD_SUB)}>{sizeLine(fav.session)}</p>
            {ran && <p className={cn("tabular-nums", CARD_SUB)}>Last run {dayInLine(ran)}</p>}
          </div>
          <SessionCardMenu
            fav={fav}
            onRename={() => setRenaming(fav.id)}
            onEdit={() => navigate({ to: "/custom-session", search: { edit: fav.id } })}
            onShare={() => onShare(fav)}
            onDelete={() => setConfirmDelete(fav.id)}
          />
          <button type="button" aria-label={`Start ${fav.name}`} onClick={() => onRunSaved(fav)} className={START_PILL}>Start</button>
        </div>
      )}
      <ScoreHistoryLine favId={fav.id} history={scoreHistory} />
      {confirmDelete === fav.id && (
        <div className="mt-2 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => { onDelete(fav.id); setConfirmDelete(null); }}
            className="rounded-full bg-destructive px-3 py-1 text-[13px] font-bold text-white active:opacity-80"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="rounded-full border border-border px-3 py-1 text-[13px] font-bold text-muted-foreground active:bg-muted"
          >
            Keep
          </button>
        </div>
      )}
    </div>
  );

  const runCard = ({ key, run }: { key: string; run: LastSession }) => (
    <div key={key} className={cn("px-4 py-3", CARD_SURFACE)}>
      <div className="flex items-center gap-1">
        {/* Until favorites load, a run of a saved session counts as starred */}
        {starButton(run.label, !loaded && !!run.sourceId, () => star(key, run))}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-words type-card-sm">{run.label}</p>
          <p className={cn("mt-0.5 tabular-nums", CARD_SUB)}>{sizeLine(blocksToDrills(run.blocks))}</p>
          {run.at && <p className={cn("tabular-nums", CARD_SUB)}>{dayLabel(run.at)}</p>}
        </div>
        <button type="button" aria-label={`Start ${run.label}`} onClick={() => onRunRecent(run)} className={START_PILL}>Start</button>
      </div>
      {limitAt === key && !isPro && (
        <p className={cn("mt-2", CARD_SUB)}>
          Free keeps {FREE_LIMIT} favorite.{" "}
          <button type="button" onClick={() => setProOpen(true)} className="font-bold text-gold">Go Pro for unlimited</button>.
        </p>
      )}
    </div>
  );

  return (
    <AppShell showBack onBack={onBack}>
      <div className="pb-14">
        <h1 className="pt-2 type-title">{MY_SESSIONS.label}</h1>

        <div className="mt-5 grid grid-cols-2 gap-2" role="tablist">
          {([["favorites", "Favorites"], ["all", "All"]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => onTab(key)}
              className={cn(
                "min-h-[44px] rounded-full border type-chip",
                tab === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground active:bg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-2.5">
          {!loaded && <div aria-hidden className={cn("h-[68px]", CARD_SURFACE)} />}
          {tab === "favorites" ? (
            <>
              {loaded && favorites.length === 0 && (
                <p className="px-6 py-8 text-center text-[15px] text-muted-foreground">
                  No favorites yet. Build your own, or tap the star on a session in All.
                </p>
              )}
              {favorites.map(favCard)}
              {!isPro && (
                <p className={cn("rounded-[22px] border border-dashed border-border px-4 py-3", CARD_SUB)}>
                  Free keeps {FREE_LIMIT} favorite. Pro is unlimited.
                </p>
              )}
            </>
          ) : (
            <>
              {loaded && all.length === 0 && (
                <p className="px-6 py-8 text-center text-[15px] text-muted-foreground">
                  Every session you run or build shows up here.
                </p>
              )}
              {all.map((entry) => ("fav" in entry ? favCard(entry) : runCard(entry)))}
              {runs.length > 0 && (
                <p className={cn("px-1", CARD_SUB)}>Sessions without a star are kept on this phone only.</p>
              )}
            </>
          )}
          {/* Always opens the builder. The free limit only shows on Save. */}
          <button
            type="button"
            onClick={() => navigate({ to: "/custom-session" })}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-card text-primary type-button active:bg-muted"
          >
            <Plus className="h-4 w-4" /> Build a new session
          </button>
          <LibraryLink />
        </div>
      </div>

      <ProModal open={proOpen} onClose={() => setProOpen(false)} reason="Go Pro to keep as many favorites as you want." feature="Saved sessions" />
      {children}
    </AppShell>
  );
}

// Name it, then save. Used after a run.
function SaveSessionDialog({ open, onClose, name, blocks, onSaved }: {
  open: boolean;
  onClose: () => void;
  name: string;
  blocks: PracticeBlock[];
  onSaved: (fav: Favorite) => void;
}) {
  const [text, setText] = useState(name);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving || !text.trim()) return;
    setSaving(true);
    try {
      const fav = await saveCustomSessionAsync(text, blocksToDrills(blocks));
      onSaved(fav);
      onClose();
    } catch {
      toast.error("Couldn't save the session. Check your connection and try again.");
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="mx-4 rounded-[28px]">
        <DialogHeader>
          <DialogTitle className="type-card">Save this session?</DialogTitle>
        </DialogHeader>
        <p className="text-[15px] text-muted-foreground -mt-1">Give it a nickname so you can run it again anytime.</p>
        <input
          autoFocus
          aria-label="Session name"
          value={text}
          maxLength={80}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }}
          className="w-full rounded-[14px] border border-border bg-background px-4 py-3 text-[15px] font-semibold outline-none focus:border-primary"
        />
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="type-button flex-1 rounded-[14px] border border-border py-3 text-muted-foreground active:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!text.trim() || saving}
            className="type-button flex-1 rounded-[14px] bg-primary py-3 text-primary-foreground disabled:opacity-40 active:opacity-90"
          >
            Save
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Card menu ────────────────────────────────────────────────────────────────

// Three dot menu on a saved session. Add to library only
// shows for admins; its form lives outside the menu so it stays open.
function SessionCardMenu({
  fav,
  onRename,
  onEdit,
  onShare,
  onDelete,
}: {
  fav: Favorite;
  onRename: () => void;
  onEdit: () => void;
  onShare: () => void;
  onDelete: () => void;
}) {
  const lib = useLibrarySave(fav);
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Session options"
            className="shrink-0 rounded-full px-1.5 py-2.5 text-muted-foreground active:bg-muted"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[170px]">
          <DropdownMenuItem onSelect={onRename} className="gap-2.5 py-2 text-[15px]">
            <TextCursorInput className="h-4 w-4" /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onEdit} className="gap-2.5 py-2 text-[15px]">
            <Pencil className="h-4 w-4" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onShare} className="gap-2.5 py-2 text-[15px]">
            <Share className="h-4 w-4" /> Share
          </DropdownMenuItem>
          {lib.admin && (
            <DropdownMenuItem onSelect={lib.start} className="gap-2.5 py-2 text-[15px]">
              <Library className={lib.inLibrary ? "h-4 w-4 text-primary" : "h-4 w-4"} />
              {lib.inLibrary ? "In library" : "Add to library"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onDelete} className="gap-2.5 py-2 text-[15px] text-destructive focus:text-destructive">
            <Trash2 className="h-4 w-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {lib.form}
    </>
  );
}

// ─── Rename ───────────────────────────────────────────────────────────────────

// Only the name changes, so Last, Best and past runs stay as they are. Save is
// off while the name is blank.
function RenameField({ fav, onRenamed, onDone }: { fav: Favorite; onRenamed: (name: string) => void; onDone: () => void }) {
  const [text, setText] = useState(fav.name);
  const [saving, setSaving] = useState(false);
  const blank = text.trim().length === 0;

  const save = async () => {
    const clean = text.trim();
    if (!clean || saving) return;
    if (clean === fav.name) { onDone(); return; }
    setSaving(true);
    try {
      await renameFavoriteAsync(fav.id, clean);
      onRenamed(clean);
      onDone();
    } catch {
      toast.error("Couldn't rename the session. Check your connection and try again.");
      setSaving(false);
    }
  };

  return (
    <div>
      <input
        type="text"
        aria-label="Session name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") onDone(); }}
        maxLength={80}
        autoFocus
        className="h-10 w-full rounded-[10px] border-2 border-primary bg-background px-3 text-[15px] font-semibold outline-none"
      />
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={blank || saving}
          className="rounded-full bg-primary px-3.5 py-1 text-[13px] font-bold text-primary-foreground disabled:opacity-50 active:opacity-80"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="rounded-full border border-border px-3.5 py-1 text-[13px] font-bold text-muted-foreground active:bg-muted"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── Scored block history ─────────────────────────────────────────────────────

type ScoreHistory = { completedAt: string; scores: SavedBlockScores }[];

// Last and best result for a saved session with scored blocks. Best compares
// blocks passed, then total hits.
// "Last (Dec 9): 3 of 5 passed · Best: 4 of 5 passed", or null before a scored run
function scoreHistoryText(favId: string, history: ScoreHistory): string | null {
  const runs = history.filter((h) => h.scores.source === favId);
  if (runs.length === 0) return null;
  const last = runs[0];
  const rank = (r: SavedBlockScores) => r.blocks.filter(passed).length * 1000 + r.blocks.reduce((s, b) => s + b.hits, 0);
  const best = runs.reduce((a, b) => (rank(b.scores) > rank(a.scores) ? b : a));
  const short = (r: SavedBlockScores) => `${r.blocks.filter(passed).length} of ${r.blocks.length} passed`;
  const date = new Date(last.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `Last (${date}): ${short(last.scores)}${runs.length > 1 ? ` · Best: ${short(best.scores)}` : ""}`;
}

// The quick look before a saved session starts, in the mode that was tapped.
function ballsInSession(drills: Favorite["session"]): number {
  return drills.filter((d) => (d.unit ?? "balls") === "balls").reduce((n, d) => n + d.balls, 0);
}

function sessionPreview(fav: Favorite, eyebrow: string, mode: RunMode, history: ScoreHistory, onStart: () => void): PreviewData {
  const balls = ballsInSession(fav.session);
  const scored = fav.session.filter((d) => d.score).length;
  return {
    eyebrow,
    title: fav.name,
    facts: [
      { label: "Blocks", value: String(fav.session.length) },
      { label: "Balls", value: String(balls) },
      { label: "Scored", value: scored ? `${scored} block${scored !== 1 ? "s" : ""}` : "None" },
      { label: "Time", value: minutesLabel(roughMinutes(fav.session)) },
    ],
    history: scoreHistoryText(fav.id, history),
    blocks: fav.session,
    simSwitch: fav.session.some(simReady),
    startLabel: mode === "checklist" ? "Start checklist" : "Start guided",
    onStart,
  };
}

function ScoreHistoryLine({ favId, history }: { favId: string; history: ScoreHistory }) {
  const runs = history.filter((h) => h.scores.source === favId);
  if (runs.length === 0) return null;
  const last = runs[0];
  const rank = (r: SavedBlockScores) => r.blocks.filter(passed).length * 1000 + r.blocks.reduce((s, b) => s + b.hits, 0);
  const best = runs.reduce((a, b) => (rank(b.scores) > rank(a.scores) ? b : a));
  const short = (r: SavedBlockScores) => `${r.blocks.filter(passed).length} of ${r.blocks.length} passed`;
  const date = new Date(last.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
      <span className="font-semibold text-foreground">Last ({date}):</span> {short(last.scores)}
      {runs.length > 1 && <> · <span className="font-semibold text-foreground">Best:</span> {short(best.scores)}</>}
    </p>
  );
}

// ─── Stat ─────────────────────────────────────────────────────────────────────

function Stat({ label, value, serif = false }: { label: string; value: string; serif?: boolean }) {
  return (
    <div>
      <p className="text-muted-foreground type-tag">{label}</p>
      {serif
        ? <p className="mt-1.5 type-card">{value}</p>
        : <p className="mt-1.5 font-stats text-[32px] leading-none tabular-nums text-primary">{value}</p>
      }
    </div>
  );
}
