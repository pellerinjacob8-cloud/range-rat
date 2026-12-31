import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronRight, CircleDot, Flag, MapPin, Plus, RotateCcw, Trophy, Undo2, UserRound, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GameIntro, HowToButton } from "@/components/HowTo";
import { StartBar } from "@/components/StartBar";
import { NextButton } from "@/components/NextButton";
import { KEEP_ADVANCE, useAutoAdvance } from "@/lib/autoAdvance";
import { BuildCards, MoreOptionsRow } from "@/components/BuildCards";
import { ShortQuizSheet } from "@/components/ShortQuizSheet";
import { CARD_SUB, NavCard } from "@/components/NavCard";
import { shortQuizRun, type ShortQuizAnswers, type ShortQuizSession } from "@/lib/shortQuiz";
import { practiceInProgress, putBuilderDraft, putUnsavedRun } from "@/lib/unsavedRun";
import { blocksToDrills } from "@/lib/practicePlan";
import { cn } from "@/lib/utils";
import { track } from "@/lib/trackEvent";
import { loadProfileName } from "@/lib/profile";
import { loadActiveMarker, saveActiveMarker, clearActiveSession } from "@/lib/active-session";
import { fetchPlayableBag, fetchProfile, fetchSessions, type Club, type SavedSession } from "@/lib/db";
import {
  BALL_OPTIONS, CHIP_MODES, DEFAULT_BALLS, SETS_PER_STATION, UPDOWN_HOLES, UPDOWN_OPTIONS, PAR_PER_HOLE,
  buildStations, estimateMinutes, modeLabel, setPrompt, summarizeAll, summarizeSets, toParLabel,
  upDownScore, weakestStation, pickerFor,
  type ChipMode, type ChipSet, type ChipStation, type ChipStationResult, type UpDownPlayer,
} from "@/lib/chipping";

export const Route = createFileRoute("/chipping")({
  head: () => ({ meta: [{ title: "Chipping | Range Rat" }] }),
  // ?play=updown opens Up and Down set up with a friend (from Games)
  validateSearch: (search: Record<string, unknown>): { play?: "updown" } =>
    search.play === "updown" ? { play: "updown" } : {},
  component: ChippingPage,
});

const ACTIVE_KEY = "range-rat:active-chipping";
const PREFS_KEY = "range-rat:chipping-prefs";

interface PracticeConfig { mode: ChipMode; balls: number; bunker: boolean }

type Active =
  | { kind: "practice"; config: PracticeConfig; stations: ChipStation[]; results: ChipStationResult[]; sets: ChipSet[]; started: boolean }
  | { kind: "updown"; players: UpDownPlayer[]; hole: number; first?: number; holes?: number | null };

type Screen =
  | { kind: "home" }
  | { kind: "updown-setup"; players: number }
  | { kind: "active"; active: Active }
  | { kind: "practice-done"; config: PracticeConfig; stations: ChipStation[]; results: ChipStationResult[] }
  | { kind: "updown-done"; players: UpDownPlayer[]; holes: number | null };

function loadActive(): Active | null {
  try { const raw = localStorage.getItem(ACTIVE_KEY); return raw ? (JSON.parse(raw) as Active) : null; } catch { return null; }
}
function saveActive(a: Active) {
  try { localStorage.setItem(ACTIVE_KEY, JSON.stringify(a)); } catch {}
  // Home's Resume card holds one thing; only claim it when nothing else is in progress
  const marker = loadActiveMarker();
  if (marker && marker.route !== "/chipping") return;
  saveActiveMarker({
    type: "chipping",
    route: "/chipping",
    label: a.kind === "updown" ? "Up and Down" : `Chipping: ${modeLabel(a.config.mode)}`,
    subtitle: a.kind === "updown" ? (a.holes === null ? `Hole ${a.hole + 1}` : `Hole ${a.hole + 1} of ${a.holes ?? 9}`) : `Shot ${Math.min(a.results.length + 1, a.stations.length)} of ${a.stations.length}`,
  });
}
function clearActive() {
  try { localStorage.removeItem(ACTIVE_KEY); } catch {}
  if (loadActiveMarker()?.route === "/chipping") clearActiveSession();
}
function loadPrefs(): PracticeConfig {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return {
      mode: p.mode === "ladder" ? "ladder" : "mix",
      balls: BALL_OPTIONS.includes(p.balls) ? p.balls : DEFAULT_BALLS,
      bunker: !!p.bunker,
    };
  } catch { return { mode: "mix", balls: DEFAULT_BALLS, bunker: false }; }
}

function newId() { return `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; }

// Saved like putting so Home's weekly balls and streak count it
function saveChipSession(goal: string, balls: number, drills: number, makes: number, attempts: number) {
  import("@/lib/db")
    .then(({ saveSession }) => {
      const payload: SavedSession = {
        id: newId(),
        completedAt: new Date().toISOString(),
        filters: { goal, bucket: "chipping", time: 0 },
        totalBalls: balls,
        drillCount: drills,
        area: "chipping",
        makes,
        attempts,
      };
      return saveSession(payload).catch(() => saveSession(payload));
    })
    .catch(() => toast.error("Session finished, but it couldn't sync to your stats. Check your connection."));
}

function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, []);
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function ChippingPage() {
  const { play } = Route.useSearch();
  const navigate = useNavigate();
  // Up and Down is a game, so leaving it always lands on the Games tab
  const toGames = () => navigate({ to: "/games" });
  const [screen, setScreen] = useState<Screen>(() => {
    const a = loadActive();
    if (a) return { kind: "active", active: a };
    return play === "updown" ? { kind: "updown-setup", players: 2 } : { kind: "home" };
  });
  const [history, setHistory] = useState<SavedSession[] | null>(null);
  useEffect(() => {
    fetchSessions().then(setHistory).catch(() => setHistory([]));
  }, []);
  const chipHistory = (history ?? []).filter((s) => s.area === "chipping");

  const countFinished = () => {
    // first_session_completed for anyone whose first finished session is chipping
    if (history && history.length === 0) track("first_session_completed");
  };

  const startPractice = (config: PracticeConfig) => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(config)); } catch {}
    const active: Active = { kind: "practice", config, stations: buildStations(config.mode, config.bunker), results: [], sets: [], started: false };
    saveActive(active);
    track("session_started", { area: "chipping", goal: `chipping-${config.mode}`, bucket: String(config.balls) });
    setScreen({ kind: "active", active });
  };

  const startUpDown = (names: string[], holes: number | null) => {
    // With friends: a tee flip decides who picks the first spot
    const first = Math.floor(Math.random() * names.length);
    const active: Active = { kind: "updown", players: names.map((name) => ({ name, strokes: [] })), hole: 0, first, holes };
    saveActive(active);
    track("game_started", { game: "up_and_down", players: names.length, holes: holes ?? "unlimited" });
    setScreen({ kind: "active", active });
  };

  const update = (active: Active) => { saveActive(active); setScreen({ kind: "active", active }); };

  const quit = () => { clearActive(); setScreen({ kind: "home" }); };

  const finishPractice = (a: Extract<Active, { kind: "practice" }>, results: ChipStationResult[]) => {
    clearActive();
    const s = summarizeAll(results);
    if (s.balls > 0) {
      saveChipSession(`chipping-${a.config.mode}`, s.balls, results.length, s.inside, s.scored);
      track("session_completed", { area: "chipping", goal: `chipping-${a.config.mode}`, bucket: String(a.config.balls), total_balls: s.balls });
      countFinished();
    }
    setHistory((h) => h ? [{ id: newId(), completedAt: new Date().toISOString(), filters: { goal: `chipping-${a.config.mode}`, bucket: "chipping", time: 0 }, totalBalls: s.balls, drillCount: results.length, area: "chipping", makes: s.inside, attempts: s.scored }, ...h] : h);
    setScreen({ kind: "practice-done", config: a.config, stations: a.stations, results });
  };

  const finishUpDown = (players: UpDownPlayer[], holes: number | null) => {
    clearActive();
    const me = upDownScore(players[0].strokes);
    // The account holder is player 1; their score is what gets saved
    // Games with friends are kept apart from solo bests
    const goal = players.length > 1 ? "chipping-updown-h2h" : "chipping-updown";
    saveChipSession(goal, me.played, me.played, me.upAndDowns, me.played);
    track("game_completed", { game: "up_and_down", players: players.length, score_or_result: `${me.upAndDowns}/${me.played} ${toParLabel(me.toPar)}`, holes: holes ?? "unlimited" });
    countFinished();
    setHistory((h) => h ? [{ id: newId(), completedAt: new Date().toISOString(), filters: { goal, bucket: "chipping", time: 0 }, totalBalls: me.played, drillCount: me.played, area: "chipping", makes: me.upAndDowns, attempts: me.played }, ...h] : h);
    setScreen({ kind: "updown-done", players, holes });
  };

  if (screen.kind === "active") {
    const a = screen.active;
    if (a.kind === "practice") return <PracticeRunner active={a} onUpdate={update} onFinish={(r) => finishPractice(a, r)} onQuit={quit} />;
    return <UpDownRunner active={a} onUpdate={update} onFinish={(ps) => finishUpDown(ps, a.holes === undefined ? 9 : a.holes)} onQuit={() => { clearActive(); toGames(); }} />;
  }
  if (screen.kind === "practice-done") {
    return (
      <PracticeResults
        {...screen}
        history={chipHistory}
        onAgain={() => startPractice(screen.config)}
        onDone={() => setScreen({ kind: "home" })}
      />
    );
  }
  if (screen.kind === "updown-done") {
    return (
      <UpDownResults
        players={screen.players}
        history={chipHistory}
        onAgain={() => startUpDown(screen.players.map((p) => p.name), screen.holes)}
        onDone={toGames}
      />
    );
  }
  if (screen.kind === "updown-setup") {
    return <UpDownSetup initialPlayers={screen.players} onBack={toGames} onStart={startUpDown} />;
  }
  return <ChippingHome history={chipHistory} loaded={history !== null} onStart={startPractice} onUpDown={() => setScreen({ kind: "updown-setup", players: 1 })} />;
}

// ─── Home (builder) ───────────────────────────────────────────────────────────

function lastFor(history: SavedSession[], goal: string) {
  return history.find((s) => s.filters.goal === goal) ?? null;
}

function pctOf(s: SavedSession | null): number | null {
  if (!s || !s.attempts) return null;
  return Math.round(((s.makes ?? 0) / s.attempts) * 100);
}

function ChippingHome({ history, loaded, onStart, onUpDown }: {
  history: SavedSession[]; loaded: boolean; onStart: (c: PracticeConfig) => void; onUpDown: () => void;
}) {
  const navigate = useNavigate();
  const [config, setConfig] = useState<PracticeConfig>(loadPrefs);
  const [moreOpen, setMoreOpen] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  // The quiz picks clubs from the bag and pass marks from the handicap
  const [bag, setBag] = useState<Club[] | null>(null);
  const [handicap, setHandicap] = useState<number | undefined>(undefined);
  useEffect(() => {
    fetchProfile().then((p) => setHandicap(p?.handicap)).catch(() => {});
    fetchPlayableBag().then(setBag).catch(() => setBag([]));
  }, []);

  // Quiz sessions run on the Practice screen, like any built session.
  const startQuiz = (session: ShortQuizSession, answers: ShortQuizAnswers) => {
    if (practiceInProgress()) {
      toast("Finish or end the session you're in first. It's on the Practice tab.");
      return;
    }
    putUnsavedRun({ name: session.label, drills: blocksToDrills(session.blocks), ...shortQuizRun("chip", answers), guided: true });
    navigate({ to: "/practice", search: { once: true } });
  };
  const editQuiz = (session: ShortQuizSession) => {
    putBuilderDraft({ name: session.label, drills: blocksToDrills(session.blocks) });
    navigate({ to: "/custom-session", search: { draft: true } });
  };
  const stations = buildStations(config.mode, config.bunker);
  const minutes = estimateMinutes(stations.length, config.balls);
  const lastUpDown = lastFor(history, "chipping-updown");
  const bestUpDown = history.filter((s) => s.filters.goal === "chipping-updown" && s.attempts === 9)
    .reduce((b, s) => Math.max(b, s.makes ?? 0), -1);

  return (
    <AppShell showBack onBack={() => navigate({ to: "/practice" })}>
      <div className="pb-14">
        <p className="pt-2 text-muted-foreground type-label">Around the green</p>
        <h1 className="mt-1.5 type-title">Chipping</h1>

        <div className="mt-5 space-y-2.5">
          <BuildCards onForMe={() => setQuizOpen(true)} onMyself={() => navigate({ to: "/custom-session", search: { add: "chip" } })} />
          {/* Up and Down: the pressure game */}
          <NavCard
            compact
            Icon={Flag}
            title="Up and Down"
            sub={lastUpDown
              ? `Last ${lastUpDown.makes ?? 0} of ${lastUpDown.attempts ?? 9}${bestUpDown > 0 ? `, best ${bestUpDown} of 9` : ""}`
              : "Game for 1 to 4 players"}
            onClick={onUpDown}
          />
          <MoreOptionsRow sub="Shot mix and distance ladder" open={moreOpen} onToggle={() => setMoreOpen((o) => !o)} />
        </div>

        {moreOpen && (
        <>
        <p className={cn("mt-5", CARD_SUB)}>Drop a few balls, chip, rake them back. One tap per set.</p>
        <p className="mt-5 mb-2 text-muted-foreground type-label">Practice</p>
        <div className="space-y-2.5">
          {CHIP_MODES.map((m) => {
            const last = pctOf(lastFor(history, `chipping-${m.value}`));
            const active = config.mode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => setConfig((c) => ({ ...c, mode: m.value }))}
                className={cn(
                  "w-full rounded-[22px] border-2 p-4 text-left transition",
                  active ? "border-primary bg-primary/5" : "border-border bg-card active:bg-muted",
                )}
              >
                <div className="flex items-start gap-3">
                  <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", active ? "border-primary bg-primary" : "border-border")}>
                    {active && <Check className="h-3 w-3 text-primary-foreground" strokeWidth={3} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="type-item">{m.label}</p>
                    <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{m.blurb}</p>
                    {loaded && last !== null && (
                      <p className="mt-1.5 text-[13px] font-semibold text-primary">Last time: {last}% inside the circle. Beat it.</p>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <p className="mt-6 mb-2 text-muted-foreground type-label">Balls you drop</p>
        <div className="grid grid-cols-3 gap-2">
          {BALL_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setConfig((c) => ({ ...c, balls: n }))}
              className={cn(
                "h-12 rounded-[14px] border text-[15px] font-bold transition-colors",
                config.balls === n ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted active:opacity-80",
              )}
            >
              {n} balls
            </button>
          ))}
        </div>

        {config.mode === "mix" && (
          <button
            type="button"
            onClick={() => setConfig((c) => ({ ...c, bunker: !c.bunker }))}
            className="mt-3 flex w-full items-center gap-3 rounded-[22px] border border-border bg-card px-4 py-3 text-left active:bg-muted"
          >
            <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2", config.bunker ? "border-primary bg-primary" : "border-border")}>
              {config.bunker && <Check className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">Add bunker shots</span>
              <span className="block text-[13px] text-muted-foreground">Only if your practice area has a bunker</span>
            </span>
          </button>
        )}

        {/* Circle tip: how to mark it without a tape */}
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3.5">
          <CircleDot className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <p className="text-[13px] leading-relaxed">
            <span className="font-bold">Mark your circle.</span> A club on the ground is about 3 ft. Chips count inside 6 ft (two club lengths from the hole), pitches and flops inside 10 ft.
          </p>
        </div>

        {/* Preview */}
        <div className="mt-5 rounded-2xl border border-border bg-card overflow-hidden">
          <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2">
            <p className="type-item">{stations.length} shots · {SETS_PER_STATION} sets each</p>
            <p className="text-[13px] font-semibold text-muted-foreground tabular-nums">
              {stations.length * SETS_PER_STATION * config.balls} balls · about {minutes} min
            </p>
          </div>
          {stations.map((s, i) => (
            <div key={s.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
              <span className="w-5 text-[13px] font-bold text-muted-foreground tabular-nums">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{config.mode === "ladder" ? s.distance : s.name}</p>
                <p className="text-[13px] text-muted-foreground">{config.mode === "ladder" ? s.lie : `${s.distance} · ${s.lie}`}</p>
              </div>
              <span className="text-[13px] font-semibold text-muted-foreground">{s.circleFt} ft</span>
            </div>
          ))}
        </div>
        </>
        )}
      </div>

      {moreOpen && <StartBar>
        <button
          type="button"
          onClick={() => onStart(config)}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button"
        >
          Start {modeLabel(config.mode)}
        </button>
      </StartBar>}
      <ShortQuizSheet
        kind="chip"
        open={quizOpen && bag !== null}
        onClose={() => setQuizOpen(false)}
        bag={bag ?? []}
        handicap={handicap}
        onEdit={editQuiz}
        onStart={startQuiz}
      />
    </AppShell>
  );
}

// ─── Practice runner ──────────────────────────────────────────────────────────

function PracticeRunner({ active, onUpdate, onFinish, onQuit }: {
  active: Extract<Active, { kind: "practice" }>;
  onUpdate: (a: Active) => void;
  onFinish: (results: ChipStationResult[]) => void;
  onQuit: () => void;
}) {
  useWakeLock();
  const { config, stations, results, sets, started } = active;
  const idx = results.length;
  const station = stations[idx];
  const setNumber = sets.length + 1;
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [flash, setFlash] = useState<{ key: string; text: string } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);

  // The finished shot's line, shown on the next shot's intro
  const prevResult = results[results.length - 1];
  const prevStation = prevResult ? stations.find((s) => s.id === prevResult.stationId) : null;
  const prevSummary = prevResult ? summarizeSets(prevResult.sets) : null;

  // The set's answer (null = just reps) goes in when the screen moves on.
  // The very last set waits for See results.
  const [pending, setPending] = useState<{ inside: number | null } | null>(null);
  const lastSet = idx === stations.length - 1 && setNumber >= SETS_PER_STATION;
  const advance = useAutoAdvance(() => {
    if (!pending) return;
    setPending(null);
    record(pending.inside);
  });

  if (!station) return null;

  const choose = (inside: number | null) => {
    setPending({ inside });
    if (!lastSet) advance.start();
    try { navigator.vibrate?.(12); } catch {}
  };

  // Clears the answer just tapped, else takes back the last set, also when it
  // finished the shot before.
  const canUndo = !!pending || sets.length > 0 || results.length > 0;
  const undo = () => {
    advance.cancel();
    setFlash(null);
    if (pending) { setPending(null); return; }
    if (sets.length > 0) { onUpdate({ ...active, sets: sets.slice(0, -1) }); return; }
    const last = results[results.length - 1];
    if (last) onUpdate({ ...active, results: results.slice(0, -1), sets: last.sets.slice(0, -1), started: true });
  };

  // End counts finished shots, one finished by the answer just tapped included.
  const finished = pending && setNumber >= SETS_PER_STATION
    ? [...results, { stationId: station.id, sets: [...sets, { balls: config.balls, inside: pending.inside }] }]
    : results;

  const record = (inside: number | null) => {
    const nextSets = [...sets, { balls: config.balls, inside }];
    const text = inside === null ? "Reps logged." : `${inside} of ${config.balls} inside.`;
    if (nextSets.length >= SETS_PER_STATION) {
      const nextResults = [...results, { stationId: station.id, sets: nextSets }];
      if (nextResults.length >= stations.length) { onFinish(nextResults); return; }
      onUpdate({ ...active, results: nextResults, sets: [], started: false });
    } else {
      onUpdate({ ...active, sets: nextSets });
      if (flashTimer.current) clearTimeout(flashTimer.current);
      setFlash({ key: `${idx}-${nextSets.length}`, text: `${text} Rake them back and drop ${config.balls}.` });
      flashTimer.current = setTimeout(() => setFlash(null), 2200);
    }
  };

  const header = (
    <div className="flex items-center justify-between">
      <p className="text-muted-foreground tabular-nums type-label">
        Shot {idx + 1} of {stations.length}
      </p>
      <button type="button" onClick={() => setConfirmQuit(true)} className="text-muted-foreground type-label">
        End
      </button>
    </div>
  );

  const quitSheet = confirmQuit && (
    <QuitSheet
      title="End this session?"
      body={finished.length > 0 ? "The shots you finished still count toward your week." : "Nothing is saved until you finish a shot."}
      keepLabel="Keep going"
      endLabel={finished.length > 0 ? "Save and end" : "End"}
      onKeep={() => setConfirmQuit(false)}
      onEnd={() => (finished.length > 0 ? onFinish(finished) : onQuit())}
    />
  );

  // Intro: where to drop, which club, one thought
  if (!started) {
    return (
      <AppShell showBack onBack={() => setConfirmQuit(true)}>
        <div className="flex min-h-[calc(100vh-10rem)] flex-col pt-4">
          {header}
          {prevStation && prevSummary && (
            <div className="mt-3 flex items-center gap-2 rounded-[14px] bg-muted px-3.5 py-2.5 text-[13px]">
              <Check className="h-4 w-4 text-primary" />
              <span className="font-semibold">{config.mode === "ladder" ? prevStation.distance : prevStation.name}:</span>
              <span className="text-muted-foreground">{prevSummary.pct === null ? "reps only" : `${prevSummary.inside}/${prevSummary.scored} inside`}</span>
              <button type="button" onClick={undo} className="-my-2.5 -mr-2 ml-auto inline-flex h-10 items-center gap-1 px-2 font-bold text-muted-foreground active:text-foreground">
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            </div>
          )}
          <div className="flex flex-1 flex-col items-center justify-center px-2 text-center">
            <p className="text-primary type-label">{station.lie}</p>
            <h1 className="mt-2 type-hero">
              {config.mode === "ladder" ? station.distance : station.name}
            </h1>
            {config.mode !== "ladder" && <p className="mt-2 font-stats text-[24px] leading-none text-muted-foreground">{station.distance}</p>}

            <div className="mt-6 w-full max-w-[340px] space-y-2.5 text-left">
              <InfoRow Icon={MapPin} label="Drop here">{station.find}</InfoRow>
              <InfoRow Icon={Flag} label={`Club: ${station.club}`}>{station.cue}</InfoRow>
            </div>
            <p className="mt-5 text-[15px] font-semibold text-muted-foreground">
              {SETS_PER_STATION} sets of {config.balls} · inside {station.circleFt} ft counts
            </p>
          </div>
          <div className="pb-8">
            <button
              type="button"
              onClick={() => onUpdate({ ...active, started: true })}
              className="h-16 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button"
            >
              Balls down · Start
            </button>
          </div>
        </div>
        {quitSheet}
      </AppShell>
    );
  }

  // Set: one tap after walking up to look
  return (
    <AppShell showBack onBack={() => setConfirmQuit(true)}>
      <div className="flex min-h-[calc(100vh-10rem)] flex-col pt-4">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center px-2 py-6 text-center">
          <p className="text-primary type-label">
            {config.mode === "ladder" ? station.lie : `${station.name} · ${station.distance}`}
          </p>
          {config.mode === "ladder" && <h1 className="mt-1 font-stats text-[56px] leading-none">{station.distance}</h1>}
          <p className="mt-4 font-stats text-[34px] leading-none tabular-nums text-primary">
            Set {setNumber} <span className="text-muted-foreground">of {SETS_PER_STATION}</span>
          </p>
          <div className="mt-2.5 flex gap-1.5">
            {Array.from({ length: SETS_PER_STATION }, (_, i) => (
              <div key={i} className={cn("h-2 w-8 rounded-full", i < sets.length ? "bg-primary" : i === sets.length ? "bg-primary/50" : "bg-muted")} />
            ))}
          </div>
          <p className={cn("mt-2 type-label", setNumber === SETS_PER_STATION ? "text-gold" : "text-muted-foreground")}>
            {setPrompt(setNumber)}
          </p>

          <p className="mt-6 max-w-[300px] text-[15px] font-semibold leading-snug">
            Chip all {config.balls}. How many finished inside {station.circleFt} ft?
          </p>

          <div {...KEEP_ADVANCE} className="mt-5 w-full max-w-[340px] space-y-2.5">
            <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${Math.min(config.balls + 1, 6)}, minmax(0, 1fr))` }}>
              {Array.from({ length: config.balls + 1 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => choose(n)}
                  aria-pressed={pending?.inside === n}
                  className={cn(
                    "h-16 rounded-[14px] border-2 font-stats text-[26px] tabular-nums transition-colors",
                    pending?.inside === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card active:border-primary active:bg-primary active:text-primary-foreground",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => choose(null)}
              aria-pressed={pending?.inside === null}
              className={cn(
                "h-12 w-full rounded-[14px] border-2 transition-colors type-chip",
                pending?.inside === null
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-dashed border-border text-muted-foreground active:bg-muted",
              )}
            >
              Skip · just reps
            </button>
          </div>
          <div className="mt-4 flex w-full max-w-[340px] gap-2">
            <button
              type="button"
              disabled={!canUndo}
              onClick={undo}
              className="flex h-14 flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-border bg-card text-muted-foreground disabled:opacity-30 active:bg-muted type-chip"
            >
              <Undo2 className="h-4 w-4" /> Undo
            </button>
            <NextButton advance={advance} disabled={!pending} className="w-auto flex-[2]">
              {lastSet ? "See results" : setNumber < SETS_PER_STATION ? "Next set" : "Next shot"}
            </NextButton>
          </div>
        </div>
      </div>
      {flash && (
        <div className="pointer-events-none fixed inset-x-0 z-40" style={{ top: "calc(60px + env(safe-area-inset-top))" }}>
          <div key={flash.key} role="status" className="mx-auto w-full max-w-[430px] px-4">
            <div className="rounded-[14px] bg-foreground px-4 py-3 text-center text-[15px] font-semibold text-background shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 duration-200">
              {flash.text}
            </div>
          </div>
        </div>
      )}
      {quitSheet}
    </AppShell>
  );
}

// ─── Practice results ─────────────────────────────────────────────────────────

function PracticeResults({ config, stations, results, history, onAgain, onDone }: {
  config: PracticeConfig; stations: ChipStation[]; results: ChipStationResult[]; history: SavedSession[];
  onAgain: () => void; onDone: () => void;
}) {
  const total = summarizeAll(results);
  const weak = weakestStation(results, stations);
  // history[0] is this session; the one before it is "last time"
  const prev = history.filter((s) => s.filters.goal === `chipping-${config.mode}`)[1] ?? null;
  const prevPct = pctOf(prev);
  const diff = total.pct !== null && prevPct !== null ? total.pct - prevPct : null;

  return (
    <AppShell showBack onBack={onDone}>
      <div className="pb-36">
        <p className="pt-2 text-muted-foreground type-label">Chipping · {modeLabel(config.mode)}</p>
        {total.pct !== null ? (
          <>
            <div className="mt-3 flex items-end gap-3">
              <span className="font-stats text-[84px] leading-none tabular-nums text-primary">{total.pct}%</span>
              <span className="pb-3 text-[15px] font-semibold text-muted-foreground">inside the circle</span>
            </div>
            <p className="mt-1 text-[15px] text-muted-foreground tabular-nums">
              {total.inside} of {total.scored} balls · {total.balls} hit
              {diff !== null && diff !== 0 && <> · <span className={diff > 0 ? "font-semibold text-ok" : "font-semibold"}>{diff > 0 ? `+${diff}` : diff} pts vs last time</span></>}
            </p>
          </>
        ) : (
          <>
            <p className="mt-3 font-stats text-[64px] leading-none tabular-nums text-primary">{total.balls}</p>
            <p className="mt-1 text-[15px] text-muted-foreground">balls of reps. Score a set next time to track it.</p>
          </>
        )}

        <div className="mt-6 space-y-2">
          {results.map((r) => {
            const st = stations.find((s) => s.id === r.stationId);
            const s = summarizeSets(r.sets);
            if (!st) return null;
            return (
              <div key={r.stationId} className="rounded-2xl border border-border bg-card px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="type-item">{config.mode === "ladder" ? st.distance : st.name}</p>
                    <p className="text-[13px] text-muted-foreground">Inside {st.circleFt} ft</p>
                  </div>
                  <p className="font-stats text-[26px] leading-none tabular-nums">
                    {s.pct === null ? <span className="text-[15px] font-sans font-semibold text-muted-foreground">reps</span> : <>{s.inside}<span className="text-muted-foreground/60">/{s.scored}</span></>}
                  </p>
                </div>
                {s.pct !== null && (
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div className={cn("h-full rounded-full", weak?.id === st.id ? "bg-destructive/60" : "bg-primary")} style={{ width: `${s.pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {weak && (
          <div className="mt-4 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3.5">
            <p className="type-item">Work on: {config.mode === "ladder" ? weak.distance : weak.name}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{weak.cue}</p>
          </div>
        )}
      </div>
      <BottomBar>
        <div className="flex gap-2">
          <button type="button" onClick={onAgain} className="flex flex-1 items-center justify-center gap-1.5 h-14 rounded-[14px] border border-border bg-card active:bg-muted type-button">
            <RotateCcw className="h-4 w-4" /> Again
          </button>
          <button type="button" onClick={onDone} className="flex-[2] h-14 rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button">
            Done
          </button>
        </div>
      </BottomBar>
    </AppShell>
  );
}

// ─── Up and Down ─────────────────────────────────────────────────────────────

const HOLE_CHOICES: { value: number | null; label: string }[] = [
  { value: 9, label: "9 holes" },
  { value: 18, label: "18 holes" },
  { value: null, label: "Unlimited" },
];
const MAX_PLAYERS = 4;

function UpDownSetup({ initialPlayers, onBack, onStart }: { initialPlayers: number; onBack: () => void; onStart: (names: string[], holes: number | null) => void }) {
  const me = loadProfileName() || "You";
  const [friends, setFriends] = useState<string[]>(() => Array.from({ length: Math.max(0, initialPlayers - 1) }, () => ""));
  const [holes, setHoles] = useState<number | null>(9);
  const names = [me, ...friends.map((f, i) => f.trim() || `Player ${i + 2}`)];
  return (
    <AppShell showBack onBack={onBack}>
      <div className="pb-14">
        <GameIntro game="up-and-down" auto />

        <p className="mt-6 mb-2 text-muted-foreground type-label">Holes</p>
        <div className="grid grid-cols-3 gap-2">
          {HOLE_CHOICES.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => setHoles(c.value)}
              className={cn(
                "h-12 rounded-[14px] border text-[15px] font-bold transition-colors",
                holes === c.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted active:opacity-80",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        {holes === null && <p className="mt-2 text-[13px] text-muted-foreground">Play as many as you like. Tap Finish when you're done.</p>}

        <p className="mt-6 mb-2 text-muted-foreground type-label">Players</p>
        <div className="space-y-2">
          <div className="flex h-12 items-center gap-2.5 rounded-[14px] border border-border bg-card px-4">
            <UserRound className="h-4 w-4 text-muted-foreground" />
            <span className="text-[15px] font-semibold">{me}</span>
          </div>
          {friends.map((f, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                value={f}
                onChange={(e) => setFriends((fs) => fs.map((x, j) => (j === i ? e.target.value.slice(0, 20) : x)))}
                placeholder={`Player ${i + 2} name`}
                className="h-12 min-w-0 flex-1 rounded-[14px] border border-border bg-card px-4 text-[16px] outline-none focus:border-primary"
              />
              <button
                type="button"
                aria-label={`Remove player ${i + 2}`}
                onClick={() => setFriends((fs) => fs.filter((_, j) => j !== i))}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-border text-muted-foreground active:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
          {names.length < MAX_PLAYERS && (
            <button
              type="button"
              onClick={() => setFriends((fs) => [...fs, ""])}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] border-2 border-dashed border-border text-muted-foreground active:bg-muted type-button"
            >
              <Plus className="h-4 w-4" /> Add player
            </button>
          )}
        </div>
      </div>
      <StartBar>
        <button
          type="button"
          onClick={() => onStart(names, holes)}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button"
        >
          Tee off
        </button>
      </StartBar>
    </AppShell>
  );
}

// Holes every player has a score on
function completeHoles(players: UpDownPlayer[]): number {
  let n = 0;
  while (players.every((p) => p.strokes[n] !== undefined)) n++;
  return n;
}

function trimTo(players: UpDownPlayer[], n: number): UpDownPlayer[] {
  return players.map((p) => ({ ...p, strokes: p.strokes.slice(0, n) }));
}

function UpDownRunner({ active, onUpdate, onFinish, onQuit }: {
  active: Extract<Active, { kind: "updown" }>;
  onUpdate: (a: Active) => void;
  onFinish: (players: UpDownPlayer[]) => void;
  onQuit: () => void;
}) {
  useWakeLock();
  const { players, hole } = active;
  // Older saved rounds have no `holes`; they were 9
  const total = active.holes === undefined ? 9 : active.holes;
  const idea = UPDOWN_HOLES[hole % UPDOWN_HOLES.length];
  const [confirmQuit, setConfirmQuit] = useState(false);
  const solo = players.length === 1;
  const isLast = total !== null && hole >= total - 1;
  const advance = useAutoAdvance(() => goNext());

  const picker = solo ? 0 : pickerFor(players, hole, active.first ?? 0);
  let pickReason = "Won the tee flip";
  if (hole > 0 && !solo) {
    const last = players.map((p) => p.strokes[hole - 1] as number);
    const low = Math.min(...last);
    pickReason = last.filter((x) => x === low).length > 1 ? `Hole ${hole} tied, picks again` : `Won hole ${hole}`;
  }

  const finishNow = (ps: UpDownPlayer[]) => {
    const n = completeHoles(ps);
    if (n === 0) { onQuit(); return; }
    onFinish(trimTo(ps, n));
  };

  const goNext = () => {
    if (isLast) { onFinish(trimTo(players, total as number)); return; }
    onUpdate({ ...active, hole: hole + 1 });
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch {}
  };

  const setStrokes = (p: number, strokes: number) => {
    const next = players.map((pl, i) => {
      if (i !== p) return pl;
      const s = [...pl.strokes];
      s[hole] = strokes;
      return { ...pl, strokes: s };
    });
    onUpdate({ ...active, players: next });
    try { navigator.vibrate?.(12); } catch {}
    // Solo: move on by itself once Next has filled. With friends, and on the
    // last hole, it waits for the button.
    if (solo && !isLast) advance.start();
  };

  const allIn = players.every((p) => p.strokes[hole] !== undefined);
  const goBack = () => {
    if (hole > 0) onUpdate({ ...active, hole: hole - 1 });
  };
  const done = completeHoles(players);

  return (
    <AppShell showBack onBack={() => setConfirmQuit(true)} headerAction={<HowToButton game="up-and-down" />}>
      {total !== null && (
        <div className="-mx-4 h-1 overflow-hidden bg-muted" style={{ width: "calc(100% + 2rem)" }}>
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${(hole / total) * 100}%` }} />
        </div>
      )}
      <div className="pt-4 pb-36">
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground tabular-nums type-label">
            Hole {hole + 1}{total !== null ? ` of ${total}` : ""} · Par {PAR_PER_HOLE}
          </p>
          <button type="button" onClick={() => setConfirmQuit(true)} className="text-muted-foreground type-label">End</button>
        </div>

        <div key={hole} className="mt-3 rounded-2xl border border-border bg-card px-5 py-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-6 duration-300">
          <p className="text-primary type-label">{solo ? "Drop one ball" : pickReason}</p>
          <h1 className="mt-1 type-title">{solo ? "Pick your spot" : `${players[picker].name} picks the spot`}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            {solo ? "Any lie, any distance around the green. Chip it and putt it out." : "Any lie, any distance around the green. Everyone drops one ball there and plays it out."}
          </p>
          <p className="mt-2 text-[13px] text-muted-foreground">
            <span className="font-semibold text-foreground">Need an idea?</span> {idea.lie}, {idea.distance}. {idea.note}
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {players.map((p, pi) => {
            const sc = upDownScore(p.strokes.slice(0, done));
            const cur = p.strokes[hole];
            return (
              <div key={pi} className="rounded-2xl border border-border bg-card p-3.5">
                <div className="flex items-baseline justify-between">
                  <p className="type-item">{solo ? "How many shots?" : p.name}</p>
                  <p className="text-[13px] font-semibold text-muted-foreground tabular-nums">
                    {sc.played > 0 ? `${sc.upAndDowns}/${sc.played} saved · ${toParLabel(sc.toPar)}` : "Even"}
                  </p>
                </div>
                <div {...KEEP_ADVANCE} className="mt-2.5 grid grid-cols-4 gap-2">
                  {UPDOWN_OPTIONS.map((o) => (
                    <button
                      key={o.strokes}
                      type="button"
                      onClick={() => setStrokes(pi, o.strokes)}
                      className={cn(
                        "flex h-16 flex-col items-center justify-center rounded-[14px] border-2 px-1 transition-colors",
                        cur === o.strokes
                          ? o.strokes <= PAR_PER_HOLE ? "border-ok bg-ok text-white" : "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background active:bg-muted",
                      )}
                    >
                      <span className="font-stats text-[22px] leading-none tabular-nums">{o.strokes === 4 ? "4+" : o.strokes}</span>
                      <span className="mt-0.5 type-tag">{o.label === "4+" ? "or more" : o.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* The card stays on screen the whole round */}
        <p className="mt-5 mb-2 text-muted-foreground type-label">Scorecard</p>
        <Scorecard players={players} holes={Math.max(hole + 1, done)} current={hole} solo={solo} onPick={(h) => onUpdate({ ...active, hole: h })} />
      </div>

      <BottomBar>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={hole === 0}
            onClick={goBack}
            className="flex-1 h-14 rounded-[14px] border border-border bg-card text-muted-foreground disabled:opacity-30 active:bg-muted type-chip"
          >
            Back
          </button>
          {total === null && (
            <button
              type="button"
              disabled={done === 0}
              onClick={() => finishNow(players)}
              className="flex-1 h-14 rounded-[14px] border border-primary/40 bg-primary/5 text-primary disabled:opacity-30 active:opacity-80 type-chip"
            >
              Finish
            </button>
          )}
          <NextButton advance={advance} disabled={!allIn} className="w-auto flex-[2]">
            {isLast ? "See results" : "Next hole"}
          </NextButton>
        </div>
      </BottomBar>

      {confirmQuit && (
        <QuitSheet
          title="End the round?"
          body={done > 0 ? `Your ${done} finished hole${done > 1 ? "s" : ""} will be saved.` : "No holes are finished yet, so nothing will be saved."}
          keepLabel="Keep playing"
          endLabel={done > 0 ? "Save and end" : "End"}
          onKeep={() => setConfirmQuit(false)}
          onEnd={() => finishNow(players)}
        />
      )}
    </AppShell>
  );
}

// Hole-by-hole card. Scrolls sideways past 9 holes; tap a hole to fix a score.
function Scorecard({ players, holes, current, solo, onPick }: {
  players: UpDownPlayer[]; holes: number; current?: number; solo: boolean; onPick?: (hole: number) => void;
}) {
  const cols = Array.from({ length: holes }, (_, i) => i);
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full text-center text-[13px] tabular-nums">
        <thead>
          <tr className="text-muted-foreground">
            <th className="sticky left-0 bg-card px-2 py-2 text-left font-bold">Hole</th>
            {cols.map((h) => (
              <th key={h} className={cn("min-w-[30px] px-1 py-2 font-bold", h === current && "text-primary")}>
                {onPick ? <button type="button" onClick={() => onPick(h)} className="w-full">{h + 1}</button> : h + 1}
              </th>
            ))}
            <th className="px-2 py-2 font-bold">Tot</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => {
            const sc = upDownScore(p.strokes.slice(0, holes));
            return (
              <tr key={i} className="border-t border-border">
                <td className="sticky left-0 max-w-[72px] truncate bg-card px-2 py-2 text-left font-semibold">{solo ? "Shots" : p.name}</td>
                {cols.map((h) => {
                  const s = p.strokes[h];
                  return (
                    <td key={h} className={cn("px-1 py-2", h === current && "bg-primary/5")}>
                      <span className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full font-bold",
                        s === undefined ? "text-muted-foreground" : s === 1 ? "bg-gold-bg text-gold" : s <= PAR_PER_HOLE ? "bg-ok/15 text-ok" : "bg-muted",
                      )}>
                        {s === undefined ? "–" : s === 4 ? "4+" : s}
                      </span>
                    </td>
                  );
                })}
                <td className="px-2 py-2 font-bold">{sc.played > 0 ? sc.total : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function UpDownResults({ players, history, onAgain, onDone }: {
  players: UpDownPlayer[]; history: SavedSession[]; onAgain: () => void; onDone: () => void;
}) {
  const scores = players.map((p) => ({ p, s: upDownScore(p.strokes) }));
  const me = scores[0].s;
  const holes = me.played;
  const solo = players.length === 1;
  // history[0] is this round; best of the earlier solo rounds with the same hole count
  const before = history.filter((s) => s.filters.goal === "chipping-updown" && s.attempts === holes).slice(1);
  const prevBest = before.reduce((b, s) => Math.max(b, s.makes ?? 0), -1);
  const isPb = solo && before.length > 0 && me.upAndDowns > prevBest;
  const low = Math.min(...scores.map((x) => x.s.total));
  const winners = scores.filter((x) => x.s.total === low);

  const share = async () => {
    const text = solo
      ? `I got up and down ${me.upAndDowns} of ${holes} (${toParLabel(me.toPar)}) on Range Rat's Up and Down game. Can you beat it?`
      : `Up and Down on Range Rat, ${holes} holes: ${scores.map((x) => `${x.p.name} ${toParLabel(x.s.toPar)}`).join(", ")}.`;
    const url = `${window.location.origin}/chipping`;
    track("game_shared", { game: "up_and_down" });
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if ((e as Error)?.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast.success("Copied to clipboard"); } catch { toast.error("Couldn't share. Try again."); }
  };

  return (
    <AppShell showBack onBack={onDone}>
      <div className="pb-36">
        <p className="pt-2 text-muted-foreground type-label">Up and Down · {holes} hole{holes > 1 ? "s" : ""}</p>
        {solo ? (
          <>
            <div className="mt-3 flex items-end gap-3">
              <span className="font-stats text-[84px] leading-none tabular-nums text-primary">{me.upAndDowns}<span className="text-muted-foreground/60">/{holes}</span></span>
              <span className="pb-3 text-[15px] font-semibold text-muted-foreground">up and downs</span>
            </div>
            <p className="mt-1 text-[15px] text-muted-foreground tabular-nums">
              {me.total} shots · {toParLabel(me.toPar)}{me.chipIns > 0 ? ` · ${me.chipIns} chip-in${me.chipIns > 1 ? "s" : ""}` : ""}
            </p>
            {isPb && <p className="mt-2 flex items-center gap-1 type-item text-gold"><Trophy className="h-4 w-4" /> New best</p>}
          </>
        ) : (
          <>
            <h1 className="mt-2 type-title">
              {winners.length > 1 ? "All square" : `${winners[0].p.name} wins`}
            </h1>
            <div className="mt-4 space-y-2">
              {[...scores].sort((a, b) => a.s.total - b.s.total).map(({ p, s }, i) => (
                <div key={i} className={cn("flex items-center justify-between rounded-2xl border px-4 py-3", s.total === low ? "border-primary bg-primary/5" : "border-border bg-card")}>
                  <div>
                    <p className="type-item">{p.name}</p>
                    <p className="text-[13px] text-muted-foreground">{s.upAndDowns} of {holes} saved{s.chipIns > 0 ? ` · ${s.chipIns} chip-in${s.chipIns > 1 ? "s" : ""}` : ""}</p>
                  </div>
                  <p className="font-stats text-[30px] leading-none tabular-nums">{toParLabel(s.toPar)}</p>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="mt-5">
          <Scorecard players={players} holes={holes} solo={solo} />
        </div>

        <button
          type="button"
          onClick={share}
          className="mt-4 w-full rounded-[14px] border border-primary/40 bg-primary/5 py-3.5 text-primary active:opacity-80 type-button"
        >
          Share the score
        </button>
      </div>
      <BottomBar>
        <div className="flex gap-2">
          <button type="button" onClick={onAgain} className="flex flex-1 items-center justify-center gap-1.5 h-14 rounded-[14px] border border-border bg-card active:bg-muted type-button">
            <RotateCcw className="h-4 w-4" /> Again
          </button>
          <button type="button" onClick={onDone} className="flex-[2] h-14 rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button">
            Done
          </button>
        </div>
      </BottomBar>
    </AppShell>
  );
}

// ─── Shared bits ──────────────────────────────────────────────────────────────

function InfoRow({ Icon, label, children }: { Icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <Icon className="h-3.5 w-3.5 text-primary" />
      </span>
      <div className="min-w-0">
        <p className="text-primary type-label">{label}</p>
        <p className="mt-0.5 text-[15px] leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

function QuitSheet({ title, body, keepLabel, endLabel, onKeep, onEnd }: {
  title: string; body: string; keepLabel: string; endLabel: string; onKeep: () => void; onEnd: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[6px] px-4 pb-8" onClick={(e) => { if (e.target === e.currentTarget) onKeep(); }}>
      <div className="w-full max-w-[430px] rounded-[28px] bg-background p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <p className="type-card">{title}</p>
          <button type="button" onClick={onKeep} aria-label="Close" className="text-muted-foreground"><X className="h-5 w-5" /></button>
        </div>
        <p className="mt-2 text-[15px] text-muted-foreground">{body}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onKeep} className="flex-1 h-12 rounded-[14px] bg-primary text-primary-foreground type-button">{keepLabel}</button>
          <button type="button" onClick={onEnd} className="flex-1 h-12 rounded-[14px] border border-border text-destructive type-button">{endLabel}</button>
        </div>
      </div>
    </div>
  );
}

function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 z-40 bg-background before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-gradient-to-t before:from-background before:to-transparent after:absolute after:inset-x-0 after:top-full after:h-[calc(68px+env(safe-area-inset-bottom))] after:bg-background"
         style={{ bottom: "calc(68px + env(safe-area-inset-bottom))" }}>
      <div className="mx-auto w-full max-w-[430px] px-4 pt-5 pb-4">{children}</div>
    </div>
  );
}
