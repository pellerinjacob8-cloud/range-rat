import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProModal } from "@/components/ProModal";
import { GolfCalendar, WeekStrip } from "@/components/GolfCalendar";
import { streakLine } from "@/components/StreakSheet";
import { ProgressSection, CustomTestProgress } from "@/routes/tests";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { buildEvents, fetchTestsAndCombine, weeklyStreak, dayKey } from "@/lib/activity";
import { weekKey } from "@/lib/freeTaste";
import { queueInstallPrompt } from "@/lib/pwa";
import { testDef, passMark, summarize, missPattern, missTip, type TestAttempt, type TestShot, type ShotResult } from "@/lib/tests";
import type { CombineAttempt } from "@/lib/combine";
import type { CustomTestAttempt } from "@/lib/customTests";
import { PUTTING_COMBINE_ID, combineScore } from "@/lib/puttingTests";
import { allSimShots } from "@/lib/simShots";
import { TREND_RANGES, rangeStart, rangeLabel, inRange, buckets, sumInBuckets, type TrendRange } from "@/lib/statsTime";
import {
  fetchProfile, saveProfile as dbSaveProfile,
  fetchSessions,
  saveHandicapSnapshot, saveRound as dbSaveRound, fetchHandicapHistory, deleteHandicapSnapshot,
  type RoundType, type SavedSession, type HandicapSnapshot, type Profile,
} from "@/lib/db";

type Card = "handicap" | "streak" | "rounds" | "practice";
type Tab = "handicap" | "rounds" | "tests" | "misses" | "calendar";
const TABS: { value: Tab; label: string }[] = [
  { value: "rounds", label: "Rounds" },
  { value: "handicap", label: "Handicap" },
  { value: "tests", label: "Tests" },
  { value: "misses", label: "Misses" },
  { value: "calendar", label: "Calendar" },
];
const TAB_VALUES = TABS.map((t) => t.value);

export const Route = createFileRoute("/stats")({
  head: () => ({
    meta: [
      { title: "Range Rat: Stats" },
      { name: "description", content: "Your handicap, rounds, streak, tests and misses in one place." },
    ],
  }),
  // ?tab= opens a detail tab. ?log=1 opens Log a round (with ?where=sim for a
  // sim round), ?index=1 opens Update index.
  validateSearch: (search: Record<string, unknown>): { tab?: Tab; log?: boolean; where?: RoundType; index?: boolean } => {
    const yes = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
    return {
      ...(TAB_VALUES.includes(search.tab as Tab) ? { tab: search.tab as Tab } : {}),
      ...(yes(search.log) ? { log: true } : {}),
      ...(search.where === "sim" || search.where === "course" ? { where: search.where } : {}),
      ...(yes(search.index) ? { index: true } : {}),
    };
  },
  component: StatsPage,
});

// ─── Round stat config ────────────────────────────────────────────────────────

type StatKey = "gir" | "fairways" | "putts" | "upAndDowns";

/** Per-stat display + behaviour. `betterDown`: improvement means the number gets smaller. */
const STAT_CONFIG: Record<StatKey, { label: string; short: string; fmt: (v: number) => string; betterDown: boolean }> = {
  gir:        { label: "Greens in Regulation", short: "GIR",      fmt: v => `${v}%`,    betterDown: false },
  fairways:   { label: "Fairways Hit",         short: "Fairways", fmt: v => `${v}%`,    betterDown: false },
  putts:      { label: "Putts per Round",      short: "Putts",    fmt: v => String(v),  betterDown: true  },
  upAndDowns: { label: "Up & Downs",           short: "Up & Dn",  fmt: v => String(v),  betterDown: false },
};

/** Golf convention: a handicap better than scratch is shown as "+2.1", not "-2.1". */
const fmtHdx = (h: number) => (h < 0 ? `+${Math.abs(h)}` : String(h));

/** Accepts "+2.1" (plus handicap → stored negative) or plain numbers. */
const parseHdx = (raw: string): number => {
  const t = raw.trim();
  return t.startsWith("+") ? -parseFloat(t.slice(1)) : parseFloat(t);
};

/**
 * Parse a percentage stat entry. Accepts a direct percent ("39") OR a count
 * like "11/18", "11 of 18", "7/9" → the computed percentage, so golfers never
 * have to do the math. Returns null for empty/invalid/incomplete input.
 */
const parsePercentEntry = (raw: string): number | null => {
  const t = raw.trim();
  if (!t) return null;
  const frac = t.match(/^(\d+(?:\.\d+)?)\s*(?:\/|of|out of)\s*(\d+(?:\.\d+)?)$/i);
  if (frac) {
    const made = parseFloat(frac[1]);
    const total = parseFloat(frac[2]);
    if (total > 0 && made >= 0 && made <= total) return Math.round((made / total) * 100);
    return null;
  }
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
};

function loadLocalProfile(): Profile {
  try {
    const raw = localStorage.getItem("rangeRat_profile");
    if (raw) {
      const p = JSON.parse(raw) as Profile & { name?: string };
      return {
        firstName: p.firstName ?? p.name ?? "",
        lastName: p.lastName ?? "",
        handedness: p.handedness,
        createdDate: p.createdDate ?? Date.now(),
      };
    }
  } catch {}
  return { firstName: "", lastName: "", createdDate: Date.now() };
}

// Today's date on the phone, as YYYY-MM-DD. toISOString() is UTC, so in the
// evening in the US it already reads tomorrow.
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "Thu, Dec 4" for a YYYY-MM-DD picked in the date field.
function fmtPickedDate(date: string): string {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// ─── Miss data: tests plus Sim mode sessions ──────────────────────────────────

interface MissSource {
  at: string;
  label: string;
  shots: TestShot[];
}

function missSources(tests: TestAttempt[], sessions: SavedSession[]): MissSource[] {
  const fromTests = tests
    .filter((t) => t.shots?.length)
    .map((t): MissSource => {
      let name = "Test";
      try { name = testDef(t.testId).name; } catch {}
      return { at: t.completedAt, label: t.testId === "ladder" ? name : `${name}, ${t.club}`, shots: t.shots };
    });
  const fromSim = sessions
    .filter((s) => s.blockScores?.mode === "sim")
    .map((s): MissSource => ({ at: s.completedAt, label: "Sim mode session", shots: allSimShots(s.blockScores!.blocks) }))
    .filter((s) => s.shots.length > 0);
  return [...fromTests, ...fromSim].sort((a, b) => a.at.localeCompare(b.at));
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function StatsPage() {
  const { isPro } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [profile, setProfile] = useState<Profile>(loadLocalProfile);
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [roundHistory, setRoundHistory] = useState<HandicapSnapshot[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [testsAndCombine, setTestsAndCombine] = useState<{ tests: TestAttempt[]; combine: CombineAttempt[]; customTests?: CustomTestAttempt[] }>({ tests: [], combine: [] });
  const [card, setCard] = useState<Card>("handicap");
  const [range, setRange] = useState<TrendRange>("3M");
  const [tab, setTab] = useState<Tab>(search.tab ?? "rounds");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [proReason, setProReason] = useState<{ reason: string; feature: string } | null>(null);
  const [statDetail, setStatDetail] = useState<StatKey | null>(null);
  const [removingRound, setRemovingRound] = useState<string | null>(null);
  const [ballsOpen, setBallsOpen] = useState(false);

  const [logOpen, setLogOpen] = useState(false);
  const [roundInputs, setRoundInputs] = useState({ roundType: "course" as RoundType, holes: 18 as 9 | 18, gir: "", fairways: "", putts: "", upAndDowns: "", date: localToday() });
  // Update index: its own small form, separate from logging a round
  const [indexOpen, setIndexOpen] = useState(false);
  // plus: the "+" toggle inside the box (the iPhone decimal pad has no plus key)
  const [indexInputs, setIndexInputs] = useState({ handicap: "", plus: false, date: localToday() });

  useEffect(() => {
    fetchProfile().then((p) => {
      if (!p) return;
      setProfile(p);
      try { localStorage.setItem("rangeRat_profile", JSON.stringify(p)); } catch {}
    }).catch(() => {});
    fetchSessions().then(setSessions).catch(() => {});
    fetchHandicapHistory()
      .then(setRoundHistory)
      .catch(() => {})
      .finally(() => setHistoryLoaded(true));
    fetchTestsAndCombine().then(setTestsAndCombine).catch(() => {});
  }, []);

  // A ?tab= link opens that tab and scrolls nowhere; the param stays harmless.
  useEffect(() => { if (search.tab) setTab(search.tab); }, [search.tab]);

  // Index updates (handicap trend) vs rounds played. Round stats only read
  // course rounds: sim numbers aren't the real game.
  const indexHistory = useMemo(() => roundHistory.filter(h => h.handicap !== undefined), [roundHistory]);
  const playedRounds = useMemo(() => roundHistory.filter(h => h.kind === "round"), [roundHistory]);
  const courseRounds = useMemo(() => playedRounds.filter(h => h.roundType !== "sim"), [playedRounds]);

  const openLogRound = (where?: RoundType) => {
    const latest = playedRounds[playedRounds.length - 1];
    setRoundInputs({
      roundType: where ?? latest?.roundType ?? "course",
      holes: latest?.holes ?? 18,
      gir: latest?.gir !== undefined ? String(latest.gir) : "",
      fairways: latest?.fairways !== undefined ? String(latest.fairways) : "",
      putts: latest?.putts !== undefined ? String(latest.putts) : "",
      upAndDowns: latest?.upAndDowns !== undefined ? String(latest.upAndDowns) : "",
      date: localToday(),
    });
    setLogOpen(true);
  };

  const openIndex = () => {
    setIndexInputs({
      handicap: profile.handicap !== undefined ? String(Math.abs(profile.handicap)) : "",
      plus: profile.handicap !== undefined && profile.handicap < 0,
      date: localToday(),
    });
    setIndexOpen(true);
  };

  // From the Start button's Play choice (?log=1) or a ?index=1 link: open the
  // form once history has loaded (so it prefills from the last round), then
  // drop the params so a refresh won't reopen it.
  useEffect(() => {
    if ((!search.log && !search.index) || !historyLoaded) return;
    if (search.log) { setTab("rounds"); openLogRound(search.where); }
    else { setTab("handicap"); openIndex(); }
    navigate({ to: "/stats", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.log, search.index, historyLoaded]);

  const inRangeNum = (raw: string, min: number, max: number) => {
    if (!raw) return true;
    const n = parseFloat(raw);
    return !isNaN(n) && n >= min && n <= max;
  };
  // Percentage stats accept "11/18"-style counts; valid if empty or resolves to 0–100.
  const percentValid = (raw: string) => {
    if (!raw.trim()) return true;
    const v = parsePercentEntry(raw);
    return v !== null && v >= 0 && v <= 100;
  };
  const isSim = roundInputs.roundType === "sim";
  const roundValid =
    percentValid(roundInputs.gir) && percentValid(roundInputs.fairways) &&
    (isSim || inRangeNum(roundInputs.putts, 0, 72)) && inRangeNum(roundInputs.upAndDowns, 0, 18);
  const sortByDate = (list: HandicapSnapshot[]) =>
    [...list].sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
  const noonOf = (date: string) => (date ? new Date(date + "T12:00:00").toISOString() : new Date().toISOString());

  // A round played: course or sim, no handicap. Stats are optional.
  const saveRound = async () => {
    if (!roundValid) return;
    const round = {
      roundType: roundInputs.roundType,
      holes: roundInputs.holes,
      gir: roundInputs.gir ? parsePercentEntry(roundInputs.gir) ?? undefined : undefined,
      fairways: roundInputs.fairways ? parsePercentEntry(roundInputs.fairways) ?? undefined : undefined,
      putts: !isSim && roundInputs.putts ? parseFloat(roundInputs.putts) : undefined,
      upAndDowns: roundInputs.upAndDowns ? parseFloat(roundInputs.upAndDowns) : undefined,
      recordedAt: noonOf(roundInputs.date),
    };
    // Optimistic update, UI reflects the save immediately
    const tempId = `temp-${Date.now()}`;
    const loggedAt = new Date().toISOString();
    setRoundHistory(prev => sortByDate([...prev, { id: tempId, kind: "round", ...round, loggedAt }]));
    setLogOpen(false);
    queueInstallPrompt();
    const saved = await dbSaveRound(round);
    if (saved) setRoundHistory(prev => prev.map(h => h.id === tempId ? { ...saved, loggedAt } : h));
    else {
      setRoundHistory(prev => prev.filter(h => h.id !== tempId));
      toast.error("Couldn't save this round. Check your connection and try again.");
    }
  };

  const indexValue = indexInputs.plus ? -Math.abs(parseHdx(indexInputs.handicap)) : parseHdx(indexInputs.handicap);
  const indexValid = indexInputs.handicap !== "" && !isNaN(indexValue) && indexValue >= -10 && indexValue <= 54;

  const saveIndex = async () => {
    if (!indexValid) return;
    const hdx = indexValue;
    const recordedAt = noonOf(indexInputs.date);
    const tempId = `temp-${Date.now()}`;
    const optimistic: HandicapSnapshot = { id: tempId, kind: "index", handicap: hdx, recordedAt };
    // A back-dated update goes into history but doesn't replace a newer index.
    // Compare calendar days: an update logged today counts as the newest.
    const dayOf = (iso: string) => { const d = new Date(iso); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
    const newest = indexHistory[indexHistory.length - 1];
    const currentHdx = !newest || dayOf(recordedAt) >= dayOf(newest.recordedAt) ? hdx : newest.handicap;
    setProfile(prev => ({ ...prev, handicap: currentHdx }));
    try {
      if (currentHdx !== undefined) localStorage.setItem("rangeRat_handicap", String(currentHdx));
    } catch {}
    setRoundHistory(prev => sortByDate([...prev, optimistic]));
    setIndexOpen(false);
    queueInstallPrompt();
    dbSaveProfile({ ...profile, handicap: currentHdx }).catch(() =>
      toast.error("Couldn't update your handicap. Check your connection and try again."));
    const snapshot = await saveHandicapSnapshot(hdx, undefined, recordedAt);
    if (snapshot) setRoundHistory(prev => prev.map(h => h.id === tempId ? snapshot : h));
  };

  const removeSnapshot = async (id: string) => {
    setRemovingRound(null);
    await deleteHandicapSnapshot(id);
    const removed = roundHistory.find(h => h.id === id);
    const next = roundHistory.filter(h => h.id !== id);
    setRoundHistory(next);
    // Removing a round leaves the index alone
    if (removed?.handicap === undefined) return;
    const latest = next.filter(h => h.handicap !== undefined).slice(-1)[0];
    const updated = { ...profile, handicap: latest?.handicap };
    setProfile(updated);
    await dbSaveProfile(updated);
  };

  // Weekly streak and golf calendar: sessions, tests, Combines and rounds
  const activity = useMemo(
    () => buildEvents({ sessions, rounds: roundHistory, ...testsAndCombine }),
    [sessions, roundHistory, testsAndCombine],
  );
  const streak = useMemo(() => weeklyStreak(activity), [activity]);
  // Balls hit in a calendar month (Eastern), same count as the Practice card
  const ballsIn = useCallback((year: number, month: number) => {
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    return sessions.reduce((a, s) => (dayKey(s.completedAt).startsWith(prefix) ? a + s.totalBalls : a), 0);
  }, [sessions]);
  const misses = useMemo(() => missSources(testsAndCombine.tests, sessions), [testsAndCombine.tests, sessions]);

  // All-time strip numbers
  const totalBalls = sessions.reduce((s, x) => s + x.totalBalls, 0);
  // Balls hit split by area. Putting Green and Chipping sessions count in
  // full; putting and chipping blocks inside a range session count from
  // 2026-12-09, when those sessions started saving them (block_scores
  // shortBalls). The three always add up to totalBalls.
  const ballsByArea = sessions.reduce(
    (acc, x) => {
      const area = x.area ?? "range";
      if (area === "putting") acc.putting += x.totalBalls;
      else if (area === "chipping") acc.chipping += x.totalBalls;
      else {
        const putt = x.blockScores?.shortBalls?.putt ?? 0;
        const chip = x.blockScores?.shortBalls?.chip ?? 0;
        acc.putting += putt;
        acc.chipping += chip;
        acc.range += Math.max(0, x.totalBalls - putt - chip);
      }
      return acc;
    },
    { range: 0, putting: 0, chipping: 0 },
  );
  const testsTaken = testsAndCombine.tests.length + testsAndCombine.combine.length + (testsAndCombine.customTests?.length ?? 0);

  const showPro = (reason: string, feature: string) => setProReason({ reason, feature });
  const calendarLocked = () => showPro("Pro shows your whole golf year: past months, what you did each day, and your practice patterns.", "golf_calendar");

  // ── Round history sub-view
  if (historyOpen) {
    const sorted = [...roundHistory].sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
    const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    // Free sees the stats from their latest round; older rounds are Pro.
    const latestRoundId = playedRounds[playedRounds.length - 1]?.id;
    return (
      <AppShell>
        <div className="pb-8">
          <button type="button" onClick={() => setHistoryOpen(false)} className="flex items-center gap-1 text-primary text-[14px] font-semibold mb-4 -ml-1">
            <ChevronLeft className="h-5 w-5" /> Stats
          </button>
          <h1 className="font-display text-[32px] mb-[3px]">Round History</h1>
          <p className="text-[13px] text-muted-foreground mb-[18px]">
            {playedRounds.length} round{playedRounds.length === 1 ? "" : "s"} played, {indexHistory.length} index update{indexHistory.length === 1 ? "" : "s"}
          </p>
          {!isPro && playedRounds.length > 1 && (
            <p className="mb-3 text-[12.5px] text-muted-foreground">Your latest round is open. Pro keeps the stats from every round.</p>
          )}
          <div className="flex flex-col gap-[10px]">
            {sorted.map((entry, i) => {
              const locked = !isPro && entry.id !== latestRoundId;
              return (
                <div key={entry.id} className="rounded-[22px] border border-border bg-card p-[14px_16px]">
                  <div className="flex items-start justify-between mb-[11px]">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{fmtDate(entry.recordedAt)}</p>
                      {entry.kind === "round" ? (
                        <>
                          <p className="font-stats text-[32px] font-bold text-primary leading-none mt-[2px]">
                            {entry.roundType === "sim" ? "Sim" : "Course"}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {entry.holes ? `${entry.holes} holes` : "Round"}
                            {entry.roundType === "sim" && ", not in your stats"}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-stats text-[32px] font-bold text-primary leading-none mt-[2px]">{fmtHdx(entry.handicap ?? 0)}</p>
                          <p className="text-[10px] text-muted-foreground">Index update</p>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {i === 0 && (
                        <span className="bg-gold-bg border border-gold-border text-gold rounded-full px-[9px] py-[3px] text-[9.5px] font-bold uppercase tracking-[0.1em]">
                          Latest
                        </span>
                      )}
                      {removingRound === entry.id ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-semibold text-muted-foreground">Remove?</span>
                          <button type="button" onClick={() => removeSnapshot(entry.id)} className="rounded-full bg-destructive px-3 py-1 text-xs font-bold text-white transition active:opacity-80">Yes</button>
                          <button type="button" onClick={() => setRemovingRound(null)} className="rounded-full border border-border px-3 py-1 text-xs font-bold text-muted-foreground transition active:bg-muted">No</button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => setRemovingRound(entry.id)} aria-label={entry.kind === "round" ? "Delete round" : "Delete index update"} className="text-muted-foreground p-1 -m-1">
                          <Trash2 className="h-[15px] w-[15px]" />
                        </button>
                      )}
                    </div>
                  </div>
                  {entry.kind === "round" && (
                    <div
                      className={cn("relative grid gap-1 border-t border-border pt-[10px]", entry.roundType === "sim" ? "grid-cols-3" : "grid-cols-4", locked && "cursor-pointer")}
                      onClick={locked ? () => showPro("Pro keeps the stats from every round and turns them into practice sessions built for your game.", "round_history") : undefined}
                    >
                      {[
                        { label: "GIR", value: entry.gir !== undefined ? `${entry.gir}%` : "–" },
                        { label: "FWY", value: entry.fairways !== undefined ? `${entry.fairways}%` : "–" },
                        ...(entry.roundType === "sim" ? [] : [{ label: "PUTTS", value: entry.putts !== undefined ? String(entry.putts) : "–" }]),
                        { label: "U & D", value: entry.upAndDowns !== undefined ? String(entry.upAndDowns) : "–" },
                      ].map(({ label, value }) => (
                        <div key={label} className="text-center">
                          <p className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
                          <p className={cn("mt-[3px] font-stats text-[20px] font-bold text-foreground leading-none", locked && value !== "–" && "blur-[5px] select-none")} aria-hidden={locked && value !== "–"}>{value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <ProModal open={proReason !== null} onClose={() => setProReason(null)} reason={proReason?.reason} feature={proReason?.feature} />
      </AppShell>
    );
  }

  // ── Dashboard numbers
  const roundsInRange = playedRounds.filter((r) => inRange(r.recordedAt, range));
  const ballsInRange = sessions.filter((s) => inRange(s.completedAt, range)).reduce((a, s) => a + s.totalBalls, 0);
  const hdxStart = (() => {
    const start = rangeStart(range);
    const before = start ? indexHistory.filter((h) => new Date(h.recordedAt) < start) : [];
    const within = start ? indexHistory.filter((h) => new Date(h.recordedAt) >= start) : indexHistory;
    return before[before.length - 1]?.handicap ?? within[0]?.handicap;
  })();
  const hdxDelta = profile.handicap !== undefined && hdxStart !== undefined ? +(profile.handicap - hdxStart).toFixed(1) : null;

  const cards: { key: Card; label: string; value: string; sub: string }[] = [
    {
      key: "handicap",
      label: "Handicap",
      value: profile.handicap !== undefined ? fmtHdx(profile.handicap) : "--",
      sub: profile.handicap === undefined ? "Add your index"
        : hdxDelta === null || hdxDelta === 0 ? "No change"
        : `${hdxDelta < 0 ? "Down" : "Up"} ${Math.abs(hdxDelta).toFixed(1)}`,
    },
    { key: "streak", label: "Streak", value: String(streak.current), sub: streak.current === 1 ? "week" : "weeks" },
    { key: "rounds", label: "Rounds", value: String(roundsInRange.length), sub: rangeLabel(range) },
    { key: "practice", label: "Practice", value: ballsInRange.toLocaleString(), sub: `balls, ${rangeLabel(range)}` },
  ];

  return (
    <AppShell>
      <div className="pb-24 pt-2">
        {/* Same heading style as the Practice tab */}
        <div className="pb-2">
          <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Stats</p>
          <h1 className="mt-1.5 font-display text-[38px] leading-[0.98] tracking-[-0.01em]">Practice and play,<br />side by side.</h1>
        </div>

        {/* ── Dashboard: four big numbers, tap one to chart it ── */}
        <div className="mt-5 grid grid-cols-2 gap-2.5" role="tablist" aria-label="Dashboard">
          {cards.map((c) => {
            const active = card === c.key;
            return (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCard(c.key)}
                className={cn(
                  "rounded-[20px] border p-3.5 text-left transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card active:bg-muted",
                )}
              >
                <p className={cn("text-[11px] font-bold uppercase tracking-[0.16em]", active ? "text-primary-foreground/70" : "text-muted-foreground")}>{c.label}</p>
                {c.key === "streak" ? (
                  <>
                    <p className="mt-1 flex items-baseline gap-1.5">
                      <span className={cn("font-stats text-[36px] leading-none tabular-nums", active ? "text-primary-foreground" : "text-primary")}>{c.value}</span>
                      <span className={cn("text-[12px] font-semibold", active ? "text-primary-foreground/70" : "text-muted-foreground")}>{c.sub}</span>
                    </p>
                    {/* This week, Monday to Sunday. A light backing keeps navy days visible on the picked card. */}
                    <div className={cn("mt-2", active && "-mx-1.5 rounded-[10px] bg-background px-1.5 py-1")}>
                      <WeekStrip events={activity} size="sm" />
                    </div>
                  </>
                ) : (
                  <>
                    <p className={cn("mt-1 font-stats text-[36px] leading-none tabular-nums", active ? "text-primary-foreground" : "text-primary")}>{c.value}</p>
                    <p className={cn("mt-1 text-[12px] font-semibold truncate", active ? "text-primary-foreground/70" : "text-muted-foreground")}>{c.sub}</p>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* ── One chart for the picked card, one time filter for the page ── */}
        {/* Streak shows the month calendar instead, with no time filter */}
        <div className="mt-3 rounded-[22px] border border-border bg-card p-4">
          {card === "streak" ? (
            <GolfCalendar events={activity} isPro={isPro} onLocked={calendarLocked} streak={streak.current} ballsIn={ballsIn} />
          ) : (
          <>
          <DashChart
            card={card}
            range={range}
            indexHistory={indexHistory}
            rounds={playedRounds}
            sessions={sessions}
            activityDays={activity.map((e) => e.at)}
            onAddIndex={openIndex}
            onLogRound={() => openLogRound()}
          />
          <div className="mt-3 grid grid-cols-6 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Time range">
            {TREND_RANGES.map(r => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={cn(
                  "h-9 rounded-full text-[12px] font-bold transition-colors",
                  range === r ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {r}
              </button>
            ))}
          </div>
          </>
          )}
        </div>

        {/* ── Detail tabs ── */}
        <p className="mt-7 text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Details</p>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Details">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => setTab(t.value)}
              className={cn(
                "h-10 shrink-0 rounded-full border px-4 text-[13px] font-bold transition-colors",
                tab === t.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground active:bg-muted",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-3">
          {tab === "rounds" && (
            <RoundsPane
              isPro={isPro}
              playedRounds={playedRounds}
              courseRounds={courseRounds}
              indexCount={indexHistory.length}
              onLog={() => openLogRound()}
              onIndex={openIndex}
              onHistory={() => setHistoryOpen(true)}
              onDetail={setStatDetail}
              onPro={showPro}
            />
          )}
          {tab === "handicap" && (
            <HandicapPane handicap={profile.handicap} indexHistory={indexHistory} onIndex={openIndex} />
          )}
          {tab === "tests" && (
            <TestsPane isPro={isPro} data={testsAndCombine} onPro={showPro} />
          )}
          {tab === "misses" && (
            <MissesPane isPro={isPro} sources={misses} range={range} onPro={showPro} />
          )}
          {tab === "calendar" && (
            <div className="rounded-[22px] border border-border bg-card p-[18px]">
              <p className="font-display text-[24px] leading-tight">{streak.current} week streak</p>
              <p className="mt-1 text-[13px] text-muted-foreground leading-snug">
                {streakLine(streak)}{streak.best > streak.current ? ` Best run: ${streak.best} weeks.` : ""}
              </p>
              <div className="mt-4">
                <GolfCalendar
                  events={activity}
                  isPro={isPro}
                  onLocked={calendarLocked}
                  streak={streak.current}
                  ballsIn={ballsIn}
                />
              </div>
              <p className="mt-4 text-[12px] text-muted-foreground">Sessions, tests, short game and rounds (course or sim) all count.</p>
            </div>
          )}
        </div>

        {/* ── All time: one compact strip. Balls hit opens a small breakdown by area. ── */}
        <p className="mt-7 mb-3 text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">All time</p>
        <div className="rounded-[18px] border border-border bg-card py-3">
          <div className="grid grid-cols-4">
            {[
              { label: "Sessions", value: sessions.length },
              { label: "Balls hit", value: totalBalls },
              { label: "Tests", value: testsTaken },
              { label: "Rounds", value: playedRounds.length },
            ].map(({ label, value }, i) => {
              const balls = label === "Balls hit";
              const inner = (
                <>
                  <p className="font-stats text-[26px] leading-none text-primary tabular-nums">{value.toLocaleString()}</p>
                  <p className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    {label}
                    {balls && <ChevronDown className={cn("h-3 w-3 transition-transform duration-200", ballsOpen && "rotate-180")} />}
                  </p>
                </>
              );
              return balls ? (
                <button key={label} type="button" onClick={() => setBallsOpen((o) => !o)} aria-expanded={ballsOpen}
                  className="border-l border-border text-center">
                  {inner}
                </button>
              ) : (
                <div key={label} className={cn("text-center", i > 0 && "border-l border-border")}>{inner}</div>
              );
            })}
          </div>
          {ballsOpen && (
            <div className="mx-4 mt-3 space-y-1.5 border-t border-border pt-3">
              {[
                { label: "Driving range", value: ballsByArea.range, show: true },
                { label: "Putting", value: ballsByArea.putting, show: true },
                { label: "Chipping", value: ballsByArea.chipping, show: ballsByArea.chipping > 0 },
              ].filter((r) => r.show).map((r) => (
                <div key={r.label} className="flex items-center justify-between text-[13px]">
                  <span className="text-muted-foreground">{r.label}</span>
                  <span className="font-bold tabular-nums">{r.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Stat Detail Sheet (Pro) ── */}
      {statDetail && (
        <StatDetailSheet statKey={statDetail} history={courseRounds} onClose={() => setStatDetail(null)} />
      )}

      {/* ── Log Round Sheet ── */}
      {logOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={() => setLogOpen(false)}>
          <div className="absolute inset-0 bg-black/[0.44]" />
          <div className="relative w-full max-w-[430px] max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-[28px] bg-background p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-[18px]">
              <div>
                <h2 className="font-display text-[26px] leading-none">Log a round</h2>
              </div>
              <button type="button" onClick={() => setLogOpen(false)} aria-label="Close" className="text-muted-foreground mt-0.5">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Date played: today by default, any past day to backlog a round */}
            <div className="mb-[18px]">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-muted-foreground mb-[6px]">Date played</p>
              <label className="relative flex h-[44px] items-center justify-between rounded-[13px] border-[1.5px] border-border bg-card px-3">
                <span className="text-[14px] font-bold">
                  {roundInputs.date === localToday() ? "Today" : roundInputs.date ? fmtPickedDate(roundInputs.date) : "Pick a day"}
                </span>
                <span className="text-[12px] font-semibold text-primary">Change</span>
                <input
                  type="date"
                  value={roundInputs.date}
                  max={localToday()}
                  onChange={e => setRoundInputs(p => ({ ...p, date: e.target.value || localToday() }))}
                  aria-label="Date played"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
              {roundInputs.date && roundInputs.date !== localToday() && weekKey(noonOf(roundInputs.date)) !== weekKey(new Date()) && (
                <p className="mt-1.5 text-[12px] text-muted-foreground leading-snug">
                  Shows on your golf calendar. Only rounds from this week count toward your streak.
                </p>
              )}
            </div>

            {/* Where and how many holes */}
            <div className="mb-[18px] grid grid-cols-2 gap-[9px]">
              {([
                { label: "Where", key: "roundType", options: [["course", "Course"], ["sim", "Sim"]] },
                { label: "Holes", key: "holes", options: [[9, "9"], [18, "18"]] },
              ] as const).map(({ label, key, options }) => (
                <div key={key}>
                  <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-muted-foreground mb-[6px]">{label}</p>
                  <div className="flex h-[44px] rounded-[13px] border-[1.5px] border-border bg-card p-1 gap-1">
                    {options.map(([value, text]) => (
                      <button key={String(value)} type="button"
                        onClick={() => setRoundInputs(p => ({ ...p, [key]: value }))}
                        className={cn("flex-1 rounded-[9px] text-[13px] font-bold transition-colors",
                          roundInputs[key] === value ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {isSim && (
              <p className="-mt-2 mb-[18px] text-[12px] text-muted-foreground leading-snug">
                Sim rounds count toward your streak and calendar. Their stats stay out of your round stats and practice plans.
              </p>
            )}

            {/* 2×2 stat inputs. GIR/Fairways accept a percent or a count like "11/18". */}
            <div className="grid grid-cols-2 gap-[9px] mb-[18px]">
              {[
                { key: "gir" as const, label: "GIR", placeholder: "48 or 11/18", percent: true },
                { key: "fairways" as const, label: "Fairways", placeholder: "40 or 8/14", percent: true },
                { key: "putts" as const, label: "Putts / Round", placeholder: "31", percent: false },
                { key: "upAndDowns" as const, label: "Up & Downs", placeholder: "2", percent: false },
              ].filter(({ key }) => !(isSim && key === "putts")).map(({ key, label, placeholder, percent }) => {
                const raw = roundInputs[key];
                const computed = percent && /[/]|of/i.test(raw) ? parsePercentEntry(raw) : null;
                return (
                  <div key={key}>
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-muted-foreground mb-[6px]">{label}</p>
                    <div className="h-[50px] rounded-[13px] border-[1.5px] border-border bg-card flex items-center px-3 transition-colors focus-within:border-2 focus-within:border-primary focus-within:bg-[rgba(13,45,90,.04)]">
                      <input
                        type="text" inputMode={percent ? "text" : "decimal"}
                        value={raw}
                        onChange={e => setRoundInputs(p => ({ ...p, [key]: e.target.value }))}
                        placeholder={placeholder}
                        className="w-full min-w-0 bg-transparent outline-none font-stats text-[22px] font-semibold leading-none placeholder:text-muted-foreground/30"
                      />
                      {computed !== null && (
                        <span className="shrink-0 text-[13px] font-bold text-primary tabular-nums">= {computed}%</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-[9px]">
              <button type="button" onClick={() => setLogOpen(false)}
                className="flex-1 h-[50px] rounded-[14px] border border-border text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground bg-transparent">
                Cancel
              </button>
              <button type="button" onMouseDown={e => { e.preventDefault(); saveRound(); }}
                disabled={!roundValid}
                className="flex-[2] h-[50px] rounded-[14px] bg-primary text-primary-foreground text-[13px] font-bold uppercase tracking-[0.06em] disabled:opacity-40">
                Save Round
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Update Index Sheet ── */}
      {indexOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={() => setIndexOpen(false)}>
          <div className="absolute inset-0 bg-black/[0.44]" />
          <div className="relative w-full max-w-[430px] rounded-[28px] bg-background p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-[18px]">
              <div>
                <h2 className="font-display text-[26px] leading-none">Update index</h2>
                <input
                  type="date"
                  value={indexInputs.date}
                  max={localToday()}
                  onChange={e => setIndexInputs(p => ({ ...p, date: e.target.value }))}
                  className="mt-1 text-[12px] text-muted-foreground bg-transparent outline-none"
                />
              </div>
              <button type="button" onClick={() => setIndexOpen(false)} aria-label="Close" className="text-muted-foreground mt-0.5">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-muted-foreground mb-[6px]">Handicap Index</p>
            <div className="flex items-center h-[62px] rounded-[16px] border-2 border-primary pl-2.5 pr-[18px] gap-2.5 bg-primary/[0.04]">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => setIndexInputs(p => ({ ...p, plus: !p.plus }))}
                aria-pressed={indexInputs.plus}
                aria-label={indexInputs.plus ? "Plus handicap on" : "Plus handicap off"}
                className={cn(
                  "h-10 w-10 shrink-0 rounded-full border-2 flex items-center justify-center transition-colors",
                  indexInputs.plus ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
                )}
              >
                <Plus className="h-5 w-5" strokeWidth={2.5} />
              </button>
              <input
                type="text" inputMode="decimal" autoFocus
                value={indexInputs.handicap}
                onChange={e => {
                  // A typed "+" (keyboards that have one) turns the toggle on
                  const v = e.target.value;
                  if (v.trim().startsWith("+")) setIndexInputs(p => ({ ...p, plus: true, handicap: v.trim().slice(1) }));
                  else setIndexInputs(p => ({ ...p, handicap: v }));
                }}
                onKeyDown={e => { if (e.key === "Enter") saveIndex(); }}
                placeholder="22.8"
                className="flex-1 min-w-0 bg-transparent outline-none font-stats text-[40px] font-bold leading-none text-primary placeholder:text-muted-foreground/30"
              />
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground mt-1">HDX</span>
            </div>
            <p className="mt-2 mb-[18px] text-[12px] text-muted-foreground">Tap + for a plus handicap.</p>
            <div className="flex gap-[9px]">
              <button type="button" onClick={() => setIndexOpen(false)}
                className="flex-1 h-[50px] rounded-[14px] border border-border text-[13px] font-bold uppercase tracking-[0.06em] text-muted-foreground bg-transparent">
                Cancel
              </button>
              <button type="button" onMouseDown={e => { e.preventDefault(); saveIndex(); }}
                disabled={!indexValid}
                className="flex-[2] h-[50px] rounded-[14px] bg-primary text-primary-foreground text-[13px] font-bold uppercase tracking-[0.06em] disabled:opacity-40">
                Save Index
              </button>
            </div>
          </div>
        </div>
      )}

      <ProModal open={proReason !== null} onClose={() => setProReason(null)} reason={proReason?.reason} feature={proReason?.feature} />
    </AppShell>
  );
}

// ─── Dashboard chart ──────────────────────────────────────────────────────────

function DashChart({ card, range, indexHistory, rounds, sessions, activityDays, onAddIndex, onLogRound }: {
  card: Card;
  range: TrendRange;
  indexHistory: HandicapSnapshot[];
  rounds: HandicapSnapshot[];
  sessions: SavedSession[];
  activityDays: string[];
  onAddIndex: () => void;
  onLogRound: () => void;
}) {
  if (card === "handicap") {
    if (indexHistory.length === 0) {
      return <EmptyCard text="Add your handicap index to see your trend here." action="Add your index" onAction={onAddIndex} />;
    }
    return <HandicapTrend history={indexHistory} range={range} />;
  }

  const earliest = [
    indexHistory[0]?.recordedAt, rounds[0]?.recordedAt,
    [...sessions].sort((a, b) => a.completedAt.localeCompare(b.completedAt))[0]?.completedAt,
    activityDays[0],
  ].filter(Boolean).sort()[0] ?? null;
  const list = buckets(range, earliest);

  if (card === "rounds") {
    if (rounds.length === 0) {
      return <EmptyCard text="Log your first round to see it here. Course and sim rounds both count." action="Log a round" onAction={onLogRound} />;
    }
    const course = sumInBuckets(list, rounds.filter((r) => r.roundType !== "sim"), (r) => r.recordedAt, () => 1);
    const sim = sumInBuckets(list, rounds.filter((r) => r.roundType === "sim"), (r) => r.recordedAt, () => 1);
    return (
      <>
        <ChartTitle title="Rounds played" note={sim.some((n) => n > 0) ? "Course, sim lighter" : undefined} />
        <Bars labels={list.map((b) => b.label)} values={course} extra={sim} />
      </>
    );
  }

  if (card === "practice") {
    if (sessions.length === 0) {
      return <EmptyCard text="Finish a practice session to see your balls hit here." action="Start practicing" to="/practice" />;
    }
    const balls = sumInBuckets(list, sessions, (s) => s.completedAt, (s) => s.totalBalls);
    return (
      <>
        <ChartTitle title="Balls hit" />
        <Bars labels={list.map((b) => b.label)} values={balls} />
      </>
    );
  }

  // Streak shows the golf calendar instead (see the dashboard)
  return null;
}

function ChartTitle({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <p className="text-[13px] font-bold">{title}</p>
      {note && <p className="text-[11.5px] font-semibold text-muted-foreground">{note}</p>}
    </div>
  );
}

function EmptyCard({ text, action, onAction, to }: { text: string; action: string; onAction?: () => void; to?: "/practice" | "/tests" }) {
  const cls = "mt-3 inline-flex h-10 items-center justify-center gap-1.5 rounded-[12px] bg-primary px-4 text-[13px] font-bold text-primary-foreground active:opacity-90";
  return (
    <div className="py-4 text-center">
      <p className="mx-auto max-w-[260px] text-[14px] text-muted-foreground leading-snug">{text}</p>
      {to ? (
        <Link to={to} className={cls}>{action}</Link>
      ) : (
        <button type="button" onClick={onAction} className={cls}>{action}</button>
      )}
    </div>
  );
}

// Simple bar chart. `extra` stacks a lighter bar on top (sim rounds).
function Bars({ labels, values, extra }: { labels: string[]; values: number[]; extra?: number[] }) {
  const totals = values.map((v, i) => v + (extra?.[i] ?? 0));
  const max = Math.max(...totals, 1);
  const showLabels = labels.length > 6 ? [0, labels.length - 1] : labels.map((_, i) => i);
  return (
    <div>
      <div className="flex h-[96px] items-end gap-1">
        {values.map((v, i) => {
          const e = extra?.[i] ?? 0;
          return (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={`${labels[i]}: ${v + e}`}>
              {e > 0 && <div className="w-full rounded-t-[4px] bg-primary/30" style={{ height: `${(e / max) * 100}%` }} />}
              <div
                className={cn("w-full bg-primary", e > 0 ? "" : "rounded-t-[4px]", v === 0 && e === 0 && "bg-muted")}
                style={{ height: v === 0 && e === 0 ? 3 : `${(v / max) * 100}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between">
        {showLabels.map((i) => (
          <span key={i} className="text-[9.5px] font-semibold text-muted-foreground" style={{ letterSpacing: ".04em" }}>{labels[i]}</span>
        ))}
      </div>
    </div>
  );
}

// ─── Handicap trend (free) ────────────────────────────────────────────────────

// Like a stock chart: the line starts at the index you had on the range's
// first day, and the change for that range sits on top.
function HandicapTrend({ history, range }: { history: HandicapSnapshot[]; range: TrendRange }) {
  const start = rangeStart(range);
  const within = start ? history.filter(h => new Date(h.recordedAt) >= start) : history;
  const before = start ? history.filter(h => new Date(h.recordedAt) < start) : [];
  const carried = before[before.length - 1];
  // The index carried in from before the range, placed on the range's first day
  const points: HandicapSnapshot[] = carried && start
    ? [{ ...carried, id: "range-start", recordedAt: start.toISOString() }, ...within]
    : within;
  const fromDate = start && carried ? start : points[0] ? new Date(points[0].recordedAt) : null;
  const sameYear = fromDate && fromDate.getFullYear() === new Date().getFullYear();
  const fromLabel = fromDate?.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  const first = points[0]?.handicap;
  const last = points[points.length - 1]?.handicap;
  const delta = first !== undefined && last !== undefined ? +(last - first).toFixed(1) : null;

  return (
    <div>
      {points.length > 1 && delta !== null ? (
        <p className="mb-2 text-[13px] font-bold">
          {delta === 0 ? (
            <span className="text-muted-foreground">No change since {fromLabel}</span>
          ) : (
            // Lower is better: going down is the good direction
            <span className={delta < 0 ? "text-[var(--ok)]" : "text-destructive"}>
              {delta < 0 ? "Down" : "Up"} {Math.abs(delta).toFixed(1)} since {fromLabel}
            </span>
          )}
        </p>
      ) : (
        <p className="mb-2 text-[13px] text-muted-foreground">
          {points.length === 1 ? `No index updates since ${fromLabel}. Update it when it changes to see your trend.` : "No index updates in this range."}
        </p>
      )}
      {points.length > 1 && <HandicapChart history={points} />}
    </div>
  );
}

function HandicapChart({ history }: { history: HandicapSnapshot[] }) {
  const W = 300, H = 68, P = 8;
  const values = history.map(h => h.handicap ?? 0);
  const labels = history.map(h => fmtDay(h.recordedAt));

  // Higher handicap = worse golfer = higher on the chart, so improvement falls toward 0
  const lo = Math.min(...values), hi = Math.max(...values), rng = hi - lo || 1;
  const pts = values.map((v, i) => {
    const x = P + (i / (values.length - 1)) * (W - P * 2);
    const pct = (v - lo) / rng;
    const y = (H - P) - pct * (H - P * 2);
    return [x, y] as [number, number];
  });
  const line = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const areaPath = `M${pts[0][0]},${H} ` + pts.map(([x, y]) => `L${x},${y}`).join(" ") + ` L${pts[pts.length - 1][0]},${H}Z`;

  return (
    <>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id="hdx-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.15" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#hdx-grad)" />
        <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y}
            r={i === pts.length - 1 ? 4 : 2.5}
            fill={i === pts.length - 1 ? "var(--primary)" : "var(--background)"}
            stroke="var(--primary)" strokeWidth="1.5" />
        ))}
      </svg>
      <div className="flex justify-between mt-1.5">
        {/* Long ranges show only the first and last dates so they don't crowd */}
        {(labels.length > 5 ? [labels[0], labels[labels.length - 1]] : labels).map((l, i) => (
          <span key={i} className="text-[9.5px] font-semibold text-muted-foreground" style={{ letterSpacing: ".04em" }}>{l}</span>
        ))}
      </div>
    </>
  );
}

// ─── "Over time" teaser for free accounts ─────────────────────────────────────

// Blurred stand-in with one honest line. No lock screen: the golfer's own
// latest numbers always show above it.
function OverTimeTeaser({ line, onTap }: { line: string; onTap: () => void }) {
  return (
    <button type="button" onClick={onTap} className="relative block w-full overflow-hidden rounded-[18px] border border-border bg-card text-left">
      <div className="blur-[5px] pointer-events-none select-none p-4" aria-hidden>
        <div className="flex h-[64px] items-end gap-1.5">
          {[40, 52, 47, 60, 58, 66, 72, 70, 78].map((h, i) => (
            <div key={i} className="flex-1 rounded-t-[4px] bg-primary/50" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
      <span className="absolute inset-0 flex items-center justify-center px-6 text-center">
        <span className="rounded-full border border-gold-border bg-gold-bg px-3.5 py-1.5 text-[12.5px] font-bold text-gold">{line}</span>
      </span>
    </button>
  );
}

// ─── Rounds ───────────────────────────────────────────────────────────────────

function RoundsPane({ isPro, playedRounds, courseRounds, indexCount, onLog, onIndex, onHistory, onDetail, onPro }: {
  isPro: boolean;
  playedRounds: HandicapSnapshot[];
  courseRounds: HandicapSnapshot[];
  indexCount: number;
  onLog: () => void;
  onIndex: () => void;
  onHistory: () => void;
  onDetail: (k: StatKey) => void;
  onPro: (reason: string, feature: string) => void;
}) {
  const latest = courseRounds[courseRounds.length - 1];
  const prev = courseRounds[courseRounds.length - 2];
  const lastPlayed = playedRounds[playedRounds.length - 1];
  return (
    <div className="rounded-[22px] border border-border bg-card p-[18px]">
      {/* Two equal actions: the index is what golfers share, rounds feed the calendar and stats */}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onLog}
          className="h-10 flex items-center justify-center gap-1.5 border border-border rounded-[10px] bg-muted text-[13px] font-bold text-primary active:bg-border/60">
          <Plus className="h-3.5 w-3.5" /> Log a round
        </button>
        <button type="button" onClick={onIndex}
          className="h-10 flex items-center justify-center gap-1.5 border border-border rounded-[10px] bg-muted text-[13px] font-bold text-primary active:bg-border/60">
          <Pencil className="h-3.5 w-3.5" /> Update index
        </button>
      </div>

      {!latest ? (
        <p className="mt-4 text-center text-[14px] text-muted-foreground leading-snug">
          {lastPlayed
            ? "Sim rounds stay out of your round stats. Log a course round to see your GIR, fairways, putts and up and downs here."
            : "Log your first round to see your GIR, fairways, putts and up and downs here."}
        </p>
      ) : (
        <>
          <p className="mt-4 mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            Latest course round, {fmtDay(latest.recordedAt)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(STAT_CONFIG) as StatKey[]).map((key) => {
              const cfg = STAT_CONFIG[key];
              const cur = latest[key];
              const last = prev?.[key];
              // Comparing rounds is history, so the change line is Pro
              const delta = isPro && cur !== undefined && last !== undefined ? +(cur - last).toFixed(1) : null;
              const improved = delta !== null && (cfg.betterDown ? delta < 0 : delta > 0);
              return (
                <button key={key} type="button"
                  onClick={() => isPro ? onDetail(key) : onPro(`Pro charts your ${cfg.label.toLowerCase()} round after round, so you can see if practice is paying off.`, "round_stats")}
                  className="rounded-[13px] border border-border bg-muted p-[10px_12px] text-left active:bg-border/60 transition-colors">
                  <div className="flex items-center justify-between">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{cfg.short}</p>
                    {isPro && <ChevronRight className="h-3 w-3 text-muted-foreground/60" />}
                  </div>
                  <p className="mt-1 font-stats text-[28px] font-bold text-primary leading-none">
                    {cur !== undefined ? cfg.fmt(cur) : "–"}
                  </p>
                  <p className="mt-1 text-[9.5px] font-semibold h-[12px]">
                    {delta !== null && delta !== 0 ? (
                      <span className={improved ? "text-[var(--ok)]" : "text-destructive"}>
                        {delta > 0 ? "▲" : "▼"} {Math.abs(delta)} vs last
                      </span>
                    ) : (
                      <span className="text-muted-foreground/50">{delta === 0 ? "even vs last" : ""}</span>
                    )}
                  </p>
                </button>
              );
            })}
          </div>
          {!isPro && (
            <div className="mt-3">
              <OverTimeTeaser
                line="See how this changes over time"
                onTap={() => onPro("Pro keeps every round and charts your GIR, fairways, putts and up and downs over time.", "round_stats")}
              />
            </div>
          )}
        </>
      )}

      {(playedRounds.length > 0 || indexCount > 0) && (
        <button type="button" onClick={onHistory}
          className="-mx-[18px] -mb-[18px] mt-4 flex w-[calc(100%+36px)] items-center justify-between border-t border-border px-[18px] py-3.5 text-left active:bg-muted transition-colors">
          <span className="text-[14px] font-semibold">Round history</span>
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            {playedRounds.length > 0
              ? `${playedRounds.length} round${playedRounds.length === 1 ? "" : "s"}`
              : `${indexCount} index update${indexCount === 1 ? "" : "s"}`}
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>
      )}
    </div>
  );
}

// ─── Handicap ─────────────────────────────────────────────────────────────────

function HandicapPane({ handicap, indexHistory, onIndex }: { handicap?: number; indexHistory: HandicapSnapshot[]; onIndex: () => void }) {
  const recent = [...indexHistory].reverse().slice(0, 8);
  return (
    <div className="rounded-[22px] border border-border bg-card p-[18px]">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Handicap index</p>
      <p className="mt-1 font-stats text-[44px] font-bold leading-none text-primary">{handicap !== undefined ? fmtHdx(handicap) : "--"}</p>
      {indexHistory.length === 0 && (
        <p className="mt-2 text-[14px] text-muted-foreground leading-snug">Add your handicap index to see it here. Range Rat isn't a handicap tracker, so update it whenever it changes.</p>
      )}
      <button type="button" onClick={onIndex}
        className="mt-4 h-11 w-full flex items-center justify-center gap-1.5 border border-border rounded-[12px] bg-muted text-[13px] font-bold text-primary active:bg-border/60">
        <Pencil className="h-3.5 w-3.5" /> {indexHistory.length === 0 ? "Add your index" : "Update index"}
      </button>
      {recent.length > 0 && (
        <div className="-mx-[18px] -mb-[18px] mt-4">
          {recent.map((h, i) => (
            <div key={h.id} className="flex items-center justify-between border-t border-border px-[18px] py-2.5">
              <span className="text-[13.5px] font-semibold">{new Date(h.recordedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
              <span className="flex items-center gap-2">
                {i === 0 && <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-gold">Current</span>}
                <span className="font-stats text-[22px] leading-none tabular-nums">{fmtHdx(h.handicap ?? 0)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Tests ────────────────────────────────────────────────────────────────────

function TestsPane({ isPro, data, onPro }: {
  isPro: boolean;
  data: { tests: TestAttempt[]; combine: CombineAttempt[]; customTests?: CustomTestAttempt[] };
  onPro: (reason: string, feature: string) => void;
}) {
  const custom = data.customTests ?? [];
  const latestOf = <T extends { completedAt: string }>(list: T[]) =>
    list.reduce<T | null>((a, t) => (!a || t.completedAt > a.completedAt ? t : a), null);

  // Latest result per test, newest first. Free sees all of these.
  const rows: { key: string; title: string; when: string; score: string; passed?: boolean }[] = [];
  const byTest = new Map<string, TestAttempt[]>();
  for (const t of data.tests) byTest.set(t.testId, [...(byTest.get(t.testId) ?? []), t]);
  for (const [, list] of byTest) {
    const t = latestOf(list)!;
    let name = "Test";
    let pass: boolean | undefined;
    try { const def = testDef(t.testId); name = def.name; pass = t.hits >= passMark(def, t.total); } catch {}
    rows.push({ key: t.id, title: t.testId === "ladder" ? name : `${name}, ${t.club}`, when: t.completedAt, score: `${t.hits}/${t.total}`, passed: pass });
  }
  const lastCombine = latestOf(data.combine);
  if (lastCombine) rows.push({ key: lastCombine.id, title: "Range Rat Combine", when: lastCombine.completedAt, score: `${lastCombine.overallScore}` });
  const byCustom = new Map<string, CustomTestAttempt[]>();
  for (const t of custom) byCustom.set(t.testId, [...(byCustom.get(t.testId) ?? []), t]);
  for (const [id, list] of byCustom) {
    const t = latestOf(list)!;
    rows.push({ key: t.id, title: t.name || "Your test", when: t.completedAt, score: id === PUTTING_COMBINE_ID ? `${combineScore(t)}` : `${t.hits}/${t.total}` });
  }
  rows.sort((a, b) => b.when.localeCompare(a.when));

  if (rows.length === 0) {
    return (
      <div className="rounded-[22px] border border-border bg-card p-[18px]">
        <EmptyCard text="Take your first test to see your score here." action="Go to tests" to="/tests" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-[22px] border border-border bg-card overflow-hidden">
        <p className="px-4 pt-3.5 pb-2 text-[15px] font-bold">Latest scores</p>
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{r.title}</p>
              <p className="text-[12px] text-muted-foreground">{fmtDay(r.when)}{r.passed !== undefined ? (r.passed ? ", passed" : ", missed the pass mark") : ""}</p>
            </div>
            <span className="font-stats text-[22px] leading-none tabular-nums">{r.score}</span>
          </div>
        ))}
      </div>
      {isPro ? (
        <>
          <ProgressSection attempts={data.tests} combine={data.combine} isPro />
          {custom.length > 0 && <CustomTestProgress attempts={custom} />}
        </>
      ) : (
        <OverTimeTeaser
          line="See how your scores change over time"
          onTap={() => onPro("Pro saves every test and shows your trend, carry spread and miss pattern over time, so you know the work is paying off.", "test_history")}
        />
      )}
    </div>
  );
}

// ─── Misses ───────────────────────────────────────────────────────────────────

function MissesPane({ isPro, sources, range, onPro }: {
  isPro: boolean;
  sources: MissSource[];
  range: TrendRange;
  onPro: (reason: string, feature: string) => void;
}) {
  if (sources.length === 0) {
    return (
      <div className="rounded-[22px] border border-border bg-card p-[18px]">
        <EmptyCard text="Take a test or run a Sim mode session to see where your misses go." action="Go to tests" to="/tests" />
      </div>
    );
  }
  const latest = sources[sources.length - 1];
  const latestSum = summarize(latest.shots);
  const inR = sources.filter((s) => inRange(s.at, range));
  const overall = summarize(inR.flatMap((s) => s.shots));
  return (
    <div className="space-y-3">
      <div className="rounded-[22px] border border-border bg-card p-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Last time, {fmtDay(latest.at)}</p>
        <p className="mt-0.5 text-[15px] font-bold">{latest.label}</p>
        <MissGrid misses={latestSum.misses} hits={latestSum.hits} />
        <p className="mt-3 text-[14px] font-semibold">{missPattern(latestSum.misses) ?? "Not enough misses to call a pattern yet."}</p>
      </div>
      {isPro ? (
        <div className="rounded-[22px] border border-border bg-card p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Over time, {rangeLabel(range)}</p>
          {inR.length === 0 ? (
            <p className="mt-2 text-[14px] text-muted-foreground">Nothing logged in this range. Try a longer one.</p>
          ) : (
            <>
              <p className="mt-0.5 text-[15px] font-bold">{inR.length} {inR.length === 1 ? "session" : "sessions"}, {overall.total} balls</p>
              <MissGrid misses={overall.misses} hits={overall.hits} />
              <p className="mt-3 text-[14px] font-semibold">{missPattern(overall.misses) ?? "Not enough misses to call a pattern yet."}</p>
              {missTip(overall.misses) && <p className="mt-1 text-[13px] text-muted-foreground leading-snug">{missTip(overall.misses)}</p>}
            </>
          )}
        </div>
      ) : (
        <OverTimeTeaser
          line="See your miss pattern over time"
          onTap={() => onPro("Pro adds up every test and Sim mode session so you can see which way you really miss, and what to work on.", "miss_patterns")}
        />
      )}
    </div>
  );
}

// Long on top, short on the bottom, left and right on the sides, in the middle.
function MissGrid({ misses, hits }: { misses: Record<Exclude<ShotResult, "in">, number>; hits: number }) {
  const cell = (label: string, n: number, strong?: boolean) => (
    <div className={cn("rounded-[12px] py-2 text-center", strong ? "bg-primary text-primary-foreground" : "bg-muted")}>
      <p className="font-stats text-[22px] leading-none tabular-nums">{n}</p>
      <p className={cn("mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em]", strong ? "text-primary-foreground/70" : "text-muted-foreground")}>{label}</p>
    </div>
  );
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5">
      <div />{cell("Long", misses.long)}<div />
      {cell("Left", misses.left)}{cell("In", hits, true)}{cell("Right", misses.right)}
      <div />{cell("Short", misses.short)}<div />
    </div>
  );
}

// ─── Stat detail sheet (Pro) ──────────────────────────────────────────────────

function StatDetailSheet({ statKey, history, onClose }: {
  statKey: StatKey;
  history: HandicapSnapshot[];
  onClose: () => void;
}) {
  const cfg = STAT_CONFIG[statKey];
  // Last 8 rounds with this stat logged, oldest → newest
  const points = history
    .filter(h => h[statKey] !== undefined)
    .map(h => ({ value: h[statKey] as number, date: h.recordedAt }))
    .slice(-8);

  const values = points.map(p => p.value);
  const latest = values[values.length - 1];
  const avg = values.length ? +(values.reduce((s, v) => s + v, 0) / values.length).toFixed(1) : undefined;
  const best = values.length ? (cfg.betterDown ? Math.min(...values) : Math.max(...values)) : undefined;

  const W = 320, H = 110, PX = 18, PT = 22, PB = 10;
  const lo = Math.min(...values), hi = Math.max(...values), rng = hi - lo || 1;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? W / 2 : PX + (i / (values.length - 1)) * (W - PX * 2);
    const y = (H - PB) - ((v - lo) / rng) * (H - PT - PB);
    return [x, y] as [number, number];
  });
  const line = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const areaPath = pts.length > 1
    ? `M${pts[0][0]},${H} ` + pts.map(([x, y]) => `L${x},${y}`).join(" ") + ` L${pts[pts.length - 1][0]},${H}Z`
    : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/[0.44]" />
      <div className="relative w-full max-w-[430px] max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-[28px] bg-background p-6 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-[18px]">
          <div>
            <h2 className="font-display text-[26px] leading-none">{cfg.label}</h2>
            <p className="text-[12px] text-muted-foreground mt-1">
              {points.length ? `Last ${points.length} round${points.length === 1 ? "" : "s"}` : "No rounds logged"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground mt-0.5">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Latest / Average / Best */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { label: "Latest", value: latest },
            { label: "Average", value: avg },
            { label: "Best", value: best },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-[13px] border border-border bg-muted p-[10px_12px] text-center">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
              <p className="mt-1 font-stats text-[26px] font-bold text-primary leading-none">
                {value !== undefined ? cfg.fmt(value) : "–"}
              </p>
            </div>
          ))}
        </div>

        {/* Chart with actual values on each point, same style as the handicap trend chart */}
        {points.length > 1 ? (
          <>
            <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }}>
              <defs>
                <linearGradient id="stat-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.15" />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill="url(#stat-grad)" />
              <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {pts.map(([x, y], i) => (
                <g key={i}>
                  <circle cx={x} cy={y}
                    r={i === pts.length - 1 ? 4 : 2.5}
                    fill={i === pts.length - 1 ? "var(--primary)" : "var(--background)"}
                    stroke="var(--primary)" strokeWidth="1.5" />
                  <text x={x} y={y - 9} textAnchor="middle"
                    fill="var(--primary)" fontSize="11" fontWeight="700"
                    fontFamily="'Barlow Condensed', sans-serif">
                    {cfg.fmt(values[i])}
                  </text>
                </g>
              ))}
            </svg>
            <div className="flex justify-between mt-1.5">
              {points.map((p, i) => (
                <span key={i} className="text-[9.5px] font-semibold text-muted-foreground" style={{ letterSpacing: ".04em" }}>
                  {fmtDay(p.date)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="text-[12px] text-muted-foreground text-center py-6">
            Log at least two rounds with {cfg.label.toLowerCase()} to see your trend.
          </p>
        )}
      </div>
    </div>
  );
}

