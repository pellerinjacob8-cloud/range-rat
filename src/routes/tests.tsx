import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, ChevronRight, CircleDot, ClipboardCheck, Crosshair,
  Lock, Minus, Play, Plus, RotateCcw, Share, Target, Trash2, TrendingUp, Trophy, Undo2, Zap,
} from "lucide-react";
import { BlockSessionView } from "@/components/BlockSessionView";
import { DispersionTarget } from "@/components/DispersionCircle";
import { takeTestTake, testShareUrl } from "@/lib/testShare";
import { loadProfileName } from "@/lib/profile";
import { loadSharedSession, shareSession, SHARE_CODE_RE } from "@/lib/sessionShare";
import { blocksToDrills, type PracticeBlock } from "@/lib/practicePlan";
import { passed as blockPassed } from "@/lib/blockScores";
import {
  attemptResults, atFreeTestLimit, bestOf, blocksPassed, clearCustomRun, FREE_TEST_LIMIT, isOwnTest,
  loadCustomRun, loadCustomTestAttempts, loadCustomTests, newTestId, parseChallengeScore, passedAll, pctOf,
  removeCustomTest, saveCustomRun, saveCustomTest, saveCustomTestAttempt, sharedTestId, syncCustomTestAttempts,
  syncCustomTests, testBalls, testBlocks,
  type CustomRun, type CustomTest, type CustomTestAttempt,
} from "@/lib/customTests";
import { AppShell } from "@/components/AppShell";
import { PUTTING_COMBINE, PUTTING_COMBINE_ID, PUTTING_TESTS, builtInTest, combineScore, isBuiltIn, pressurePutts, type BuiltInTest } from "@/lib/puttingTests";
import { ProModal } from "@/components/ProModal";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { CARD_SUB, IconTile } from "@/components/NavCard";
import { PreviewSheet, minutesLabel, roughMinutes, type PreviewData, type PreviewFact } from "@/components/PreviewSheet";
import { track } from "@/lib/trackEvent";
import { saveActiveMarker, clearActiveSession, loadActiveMarker } from "@/lib/active-session";
import { fetchPlayableBag, fetchYardages, type Club, type YardageMap } from "@/lib/db";
import { sortForYardages } from "@/lib/clubOrder";
import { loadCombineAttempts, syncCombineAttempts, type CombineAttempt } from "@/lib/combine";
import { canStartCombine } from "@/lib/combineShare";
import {
  TESTS, SET_SIZE, LADDER_RUNGS, RESULT_LABELS, ballsFor, ballsPerRung, isFullLength,
  testDef, passMark, defaultWindow, windowLabel, targetFor, ladderRungs,
  classifyMonitorShot, summarize, missPattern, missTip, attemptKey,
  loadActiveRun, saveActiveRun, clearActiveRun,
  loadTestAttempts, saveTestAttempt, syncTestAttempts, newAttemptId,
  type ActiveRun, type ShotResult, type TestAttempt, type TestConfig, type TestDef,
  type TestId, type TestShot, type TestSummary,
} from "@/lib/tests";

export const Route = createFileRoute("/tests")({
  // run: a test just built (Save & Run). shared + s: a test from a link,
  // with the sender's score ("24-30") when the link had one.
  validateSearch: (search: Record<string, unknown>) => ({
    run: typeof search.run === "string" && /^test-[\w-]{1,40}$/.test(search.run) ? search.run : undefined,
    shared: typeof search.shared === "string" && SHARE_CODE_RE.test(search.shared) ? search.shared : undefined,
    s: typeof search.s === "string" && parseChallengeScore(search.s) ? search.s : undefined,
    // take=1: a built in test from a score link (/take); the setup waits in localStorage
    take: search.take === "1" || search.take === 1 ? ("1" as const) : undefined,
  }),
  head: () => ({ meta: [{ title: "Consistency Tests | Range Rat" }] }),
  component: TestsPage,
});

const MONITOR_KEY = "range-rat:test-monitor";

// Home's Resume card holds one thing. A test only claims it when nothing
// else is in progress, and only clears it when it is the test's own marker,
// so a practice session in progress is never lost.
function markTestActive(label: string) {
  const existing = loadActiveMarker();
  if (existing && existing.type !== "test") return;
  saveActiveMarker({ type: "test", route: "/tests", label, subtitle: "Test in progress" });
}

function clearTestMarker() {
  if (loadActiveMarker()?.type === "test") clearActiveSession();
}

type Screen =
  | { kind: "lobby" }
  | { kind: "setup"; testId: TestId }
  | { kind: "run"; run: ActiveRun }
  | { kind: "results"; attempt: TestAttempt }
  | { kind: "custom-run"; run: CustomRun }
  | { kind: "custom-results"; attempt: CustomTestAttempt; run: CustomRun };

function TestsPage() {
  const { isPro, loading } = useAuth();
  if (loading) return null;
  return <TestsInner isPro={isPro} />;
}

function TestsInner({ isPro }: { isPro: boolean }) {
  const [attempts, setAttempts] = useState<TestAttempt[]>(loadTestAttempts);
  useEffect(() => { syncTestAttempts().then(setAttempts); }, []);
  const [screen, setScreen] = useState<Screen>(() => {
    const run = loadActiveRun();
    if (run) return { kind: "run", run };
    const custom = loadCustomRun();
    return custom ? { kind: "custom-run", run: custom } : { kind: "lobby" };
  });

  // ── Build a test: tests golfers make, and their results
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [customTests, setCustomTests] = useState<CustomTest[]>(loadCustomTests);
  const [customAttempts, setCustomAttempts] = useState<CustomTestAttempt[]>(loadCustomTestAttempts);
  const [testsLoaded, setTestsLoaded] = useState(false);
  useEffect(() => {
    syncCustomTests().then((t) => { setCustomTests(t); setTestsLoaded(true); });
    syncCustomTestAttempts().then(setCustomAttempts);
  }, []);

  const startCustom = (test: CustomTest, extra?: Pick<CustomRun, "challenge" | "shareCode">) => {
    const run: CustomRun = { testId: test.id, name: test.name, blocks: testBlocks(test.blocks), index: 0, taps: {}, ...extra };
    saveCustomRun(run);
    markTestActive(test.name);
    track("test_started", { test: isBuiltIn(test.id) ? test.id : "custom", blocks: run.blocks.length, balls: testBalls(test), shared: !!extra?.shareCode });
    setScreen({ kind: "custom-run", run });
    try { window.scrollTo({ top: 0 }); } catch {}
  };

  // The saved copy is always current, so updates made back to back (a tap,
  // then auto-advance or a check-off) never drop each other.
  const latestCustomRun = (fallback: CustomRun): CustomRun => {
    const saved = loadCustomRun();
    return saved && saved.testId === fallback.testId ? saved : fallback;
  };

  const updateCustomRun = (run: CustomRun) => {
    saveCustomRun(run);
    setScreen({ kind: "custom-run", run });
  };

  const finishCustom = (run: CustomRun) => {
    const blocks = attemptResults(run.blocks, run.taps);
    const attempt: CustomTestAttempt = {
      id: newAttemptId(),
      testId: run.testId,
      name: run.name,
      completedAt: new Date().toISOString(),
      blocks,
      hits: blocks.reduce((n, b) => n + b.hits, 0),
      total: blocks.reduce((n, b) => n + b.balls, 0),
    };
    saveCustomTestAttempt(attempt);
    clearCustomRun();
    clearTestMarker();
    track("test_completed", {
      test: isBuiltIn(run.testId) ? run.testId : "custom",
      hits: attempt.hits,
      total: attempt.total,
      passed: passedAll(attempt),
      blocks: blocks.length,
      blocks_passed: blocksPassed(attempt),
      ...(run.shareCode ? { code: run.shareCode } : {}),
    });
    setCustomAttempts((prev) => [...prev, attempt]);
    setScreen({ kind: "custom-results", attempt, run });
    try { window.scrollTo({ top: 0 }); } catch {}
  };

  const quitCustom = () => {
    clearCustomRun();
    clearTestMarker();
    setScreen({ kind: "lobby" });
  };

  const deleteCustom = async (id: string) => {
    try {
      await removeCustomTest(id);
      setCustomTests((prev) => prev.filter((t) => t.id !== id));
    } catch {
      toast.error("Couldn't remove the test. Check your connection and try again.");
    }
  };

  // ?run=<id> from the builder's Save & Run, ?shared=<code> from a test link,
  // ?take=1 from a built in test's score link.
  // Handled once; a test already in progress is kept. Params are cleared so
  // a refresh doesn't start it again.
  const linkHandled = useRef(false);
  useEffect(() => {
    if ((!search.run && !search.shared && !search.take) || linkHandled.current) return;
    if (search.run && !testsLoaded) return;
    linkHandled.current = true;
    const clear = () => navigate({ to: "/tests", search: {}, replace: true });
    if (screen.kind === "run" || screen.kind === "custom-run") {
      if (search.take) takeTestTake();
      toast("Finish or end the test you're in first.");
      clear();
      return;
    }
    if (search.take) {
      // Exact same setup as the sender; range or monitor follows this device.
      const config = takeTestTake();
      if (config) {
        let monitor = false;
        try { monitor = localStorage.getItem(MONITOR_KEY) === "true"; } catch {}
        start({ ...config, monitor });
        track("shared_test_started", { test: config.testId, with_score: true });
      } else {
        toast.error("Couldn't open that test. Pick it from the list.");
      }
      clear();
      return;
    }
    if (search.run) {
      const test = customTests.find((t) => t.id === search.run);
      if (test) startCustom(test);
      else toast.error("Couldn't open that test. It's in Your tests.");
      clear();
      return;
    }
    const code = search.shared!;
    const score = parseChallengeScore(search.s);
    loadSharedSession(code)
      .then(async (shared) => {
        if (!shared) { toast.error("That test isn't available."); return; }
        // Saved to Your tests so it can be run again. Tests from a link don't
        // count toward the free build limit.
        const existing = customTests.find((t) => t.id === sharedTestId(code));
        const test: CustomTest = existing ?? {
          id: sharedTestId(code),
          name: shared.name,
          blocks: blocksToDrills(testBlocks(blocksToDrills(shared.blocks))),
          createdAt: Date.now(),
          ...(shared.senderName ? { sharedBy: shared.senderName } : {}),
        };
        if (!existing) {
          saveCustomTest(test).then(() => setCustomTests((prev) => [...prev.filter((t) => t.id !== test.id), test])).catch(() => {});
        }
        startCustom(test, {
          shareCode: code,
          ...(score ? { challenge: { sender: shared.senderName, ...score } } : {}),
        });
        track("shared_test_started", { code, with_score: !!score });
      })
      .catch(() => toast.error("Couldn't load the test. Check your connection and try again."))
      .finally(clear);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.run, search.shared, search.take, testsLoaded]);

  const start = (config: TestConfig) => {
    const run: ActiveRun = { config, shots: [] };
    saveActiveRun(run);
    markTestActive(testDef(config.testId).name);
    track("test_started", { test: config.testId, monitor: config.monitor, club_type: config.clubType, window: config.window, balls: ballsFor(config) });
    setScreen({ kind: "run", run });
    try { window.scrollTo({ top: 0 }); } catch {}
  };

  const finish = (run: ActiveRun) => {
    const s = summarize(run.shots, run.config.testId);
    const attempt: TestAttempt = {
      ...run.config,
      id: newAttemptId(),
      completedAt: new Date().toISOString(),
      shots: run.shots,
      hits: s.hits,
      total: s.total,
    };
    saveTestAttempt(attempt);
    clearActiveRun();
    clearTestMarker();
    const def = testDef(attempt.testId);
    track("test_completed", {
      test: attempt.testId,
      hits: attempt.hits,
      total: attempt.total,
      passed: attempt.hits >= passMark(def, attempt.total),
      monitor: attempt.monitor,
      club_type: attempt.clubType,
    });
    setAttempts((prev) => [...prev, attempt]);
    setScreen({ kind: "results", attempt });
    try { window.scrollTo({ top: 0 }); } catch {}
  };

  const quit = () => {
    clearActiveRun();
    clearTestMarker();
    setScreen({ kind: "lobby" });
  };

  if (screen.kind === "setup") {
    return <SetupView testId={screen.testId} onBack={() => setScreen({ kind: "lobby" })} onStart={start} />;
  }
  if (screen.kind === "run") {
    return <RunView initial={screen.run} onFinish={finish} onQuit={quit} />;
  }
  if (screen.kind === "custom-run") {
    const run = screen.run;
    return (
      <BlockSessionView
        blocks={run.blocks}
        index={run.index}
        onIndexChange={(i) => updateCustomRun({ ...latestCustomRun(run), index: i })}
        taps={run.taps}
        onTapsChange={(id, t) => { const cur = latestCustomRun(run); updateCustomRun({ ...cur, taps: { ...cur.taps, [id]: t } }); }}
        checked={run.checked}
        onCheckedChange={(ids) => updateCustomRun({ ...latestCustomRun(run), checked: ids })}
        onFinish={() => finishCustom(latestCustomRun(run))}
        onDiscard={quitCustom}
      />
    );
  }
  if (screen.kind === "custom-results") {
    return (
      <CustomResultsView
        attempt={screen.attempt}
        run={screen.run}
        attempts={customAttempts.filter((a) => a.testId === screen.attempt.testId)}
        isPro={isPro}
        onAgain={() => {
          const test = customTests.find((t) => t.id === screen.run.testId) ?? builtInTest(screen.run.testId);
          if (test) startCustom(test);
          else setScreen({ kind: "lobby" });
        }}
        onDone={() => setScreen({ kind: "lobby" })}
      />
    );
  }
  if (screen.kind === "results") {
    return (
      <ResultsView
        attempt={screen.attempt}
        attempts={attempts}
        isPro={isPro}
        onAgain={() => setScreen({ kind: "setup", testId: screen.attempt.testId })}
        onDone={() => setScreen({ kind: "lobby" })}
      />
    );
  }
  return (
    <LobbyView
      attempts={attempts}
      isPro={isPro}
      onPick={(testId) => setScreen({ kind: "setup", testId })}
      onRunAgain={start}
      custom={{ tests: customTests, attempts: customAttempts, onStart: (t) => startCustom(t), onDelete: deleteCustom }}
    />
  );
}

interface CustomProps {
  tests: CustomTest[];
  attempts: CustomTestAttempt[];
  onStart: (t: CustomTest) => void;
  onDelete: (id: string) => void;
}

// ─── Lobby ────────────────────────────────────────────────────────────────────

function LobbyView({ attempts, isPro, onPick, onRunAgain, custom }: {
  attempts: TestAttempt[]; isPro: boolean; onPick: (id: TestId) => void; onRunAgain: (c: TestConfig) => void; custom: CustomProps;
}) {
  const [combine, setCombine] = useState<CombineAttempt[]>(loadCombineAttempts);
  useEffect(() => { syncCombineAttempts().then(setCombine); }, []);
  const [open, setOpen] = useState<string[]>(loadOpenRows);
  // One section open at a time (and one group inside Stock tests).
  const toggle = (id: string) => {
    setOpen((prev) => {
      const group = ROW_GROUPS.find((g) => g.includes(id)) ?? [id];
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.filter((x) => !group.includes(x)), id];
      try { localStorage.setItem(ROWS_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const tag = isPro ? undefined : "Free";
  const ownCount = custom.tests.length;
  const puttingCombine = custom.attempts.filter((a) => a.testId === PUTTING_COMBINE_ID);
  const lastCombine = combine[combine.length - 1];
  const lastPutting = puttingCombine[puttingCombine.length - 1];
  const combineSub = lastCombine || lastPutting
    ? [lastCombine && `Combine ${lastCombine.overallScore}`, lastPutting && `Putting ${combineScore(lastPutting)}`].filter(Boolean).join(" · ")
    : "Full swing and putting, out of 100";

  return (
    <AppShell>
      <div className="pb-16">
        <p className="pt-2 text-muted-foreground type-label">Test</p>
        <h1 className="mt-2 type-title">Test your game</h1>
        <p className="mt-3 text-[15px] text-muted-foreground">
          Same test, same targets, every time. See if the work is paying off.
        </p>

        {/* Four rows, each one line until tapped open. */}
        <div className="mt-7 space-y-2.5">
          <LobbyRow
            id="yours"
            open={open}
            onToggle={toggle}
            Icon={ClipboardCheck}
            title="Your tests"
            sub={ownCount === 0 ? "Build one and challenge friends" : `${ownCount} test${ownCount !== 1 ? "s" : ""} · Build a test`}
          >
            <YourTests custom={custom} isPro={isPro} onPreview={setPreview} />
          </LobbyRow>

          <LobbyRow
            id="stock"
            open={open}
            onToggle={toggle}
            Icon={Crosshair}
            title="Stock tests"
            sub="Driving range and putting"
          >
            {/* Two groups, each closed until tapped, so the row stays short. */}
            <div className="border-t border-border">
              <SubRow
                id="stock-range"
                open={open}
                onToggle={toggle}
                title="Driving range"
                sub="Stock club, ladder, fairway"
              >
                <div className="space-y-2.5">
                  {TESTS.map((def) => (
                    <TestCard
                      key={def.id}
                      def={def}
                      attempts={attempts.filter((a) => a.testId === def.id)}
                      tag={tag}
                      onPreview={setPreview}
                      onPick={() => onPick(def.id)}
                      onRunAgain={onRunAgain}
                    />
                  ))}
                </div>
              </SubRow>
              <SubRow
                id="stock-putting"
                open={open}
                onToggle={toggle}
                title="Putting"
                sub="Make, lag and pressure"
                divider
              >
                <div className="space-y-2.5">
                  {PUTTING_TESTS.map((t) => (
                    <BuiltInTestCard
                      key={t.id}
                      test={t}
                      attempts={custom.attempts.filter((a) => a.testId === t.id)}
                      tag={tag}
                      onPreview={setPreview}
                      onStart={() => custom.onStart(t)}
                    />
                  ))}
                </div>
              </SubRow>
            </div>
          </LobbyRow>

          <LobbyRow
            id="combines"
            open={open}
            onToggle={toggle}
            Icon={Trophy}
            title="Combines"
            sub={combineSub}
          >
            <CombineCard attempts={combine} isPro={isPro} />
            <div className="mt-2.5">
              <PuttingCombineCard
                attempts={puttingCombine}
                tag={tag}
                onPreview={setPreview}
                onStart={() => custom.onStart(PUTTING_COMBINE)}
              />
            </div>
          </LobbyRow>

          <LobbyRow
            id="progress"
            open={open}
            onToggle={toggle}
            Icon={TrendingUp}
            title="Your progress"
            sub={isPro ? "Trends for every test" : "Trends over time with Pro"}
          >
            <ProgressSection attempts={attempts} combine={combine} isPro={isPro} />
            {isPro && custom.attempts.length > 0 && <CustomTestProgress attempts={custom.attempts} />}
          </LobbyRow>
        </div>
      </div>
      <PreviewSheet data={preview} onClose={() => setPreview(null)} />
    </AppShell>
  );
}

// Small soft icon for cards inside an open row, so the row title stays the
// boldest thing on screen.
const SOFT_TILE = "bg-primary/10 text-primary";

// Putting Combine: a second benchmark next to the full swing Combine. Free
// to take any time; the trend lives under Your progress (Pro).
function PuttingCombineCard({ attempts, tag, onPreview, onStart }: {
  attempts: CustomTestAttempt[]; tag?: string; onPreview: (d: PreviewData) => void; onStart: () => void;
}) {
  const last = attempts[attempts.length - 1];
  const best = attempts.length ? Math.max(...attempts.map(combineScore)) : null;
  const putts = testBalls(PUTTING_COMBINE);
  const open = () => onPreview({
    eyebrow: "Benchmark",
    title: PUTTING_COMBINE.name,
    sub: "Makes up close, lags from long range. Every putt that counts adds to your score.",
    tag,
    facts: [
      { label: "Putts", value: String(putts) },
      { label: "Distance", value: "3 to 40 ft" },
      { label: "Score", value: "Out of 100" },
      { label: "Time", value: minutesLabel(roughMinutes(PUTTING_COMBINE.blocks)) },
    ],
    history: last ? `Last ${combineScore(last)} · Best ${best}` : null,
    startLabel: last ? "Run again" : "Start",
    onStart,
  });
  return (
    <button
      type="button"
      onClick={open}
      className="w-full rounded-[20px] border border-border bg-card p-3.5 text-left transition active:bg-muted/60"
    >
      <div className="flex items-center gap-3">
        <IconTile Icon={CircleDot} size="sm" className={SOFT_TILE} />
        <div className="min-w-0 flex-1">
          <h2 className="type-card-sm">Putting Combine</h2>
          <p className={cn("mt-0.5", CARD_SUB)}>
            {last ? `Last ${combineScore(last)} · Best ${best}` : `${putts} putts, 3 to 40 ft`}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </div>
    </button>
  );
}

// A built in putting test: same for everyone, no remove.
function BuiltInTestCard({ test, attempts, tag, onPreview, onStart }: {
  test: BuiltInTest; attempts: CustomTestAttempt[]; tag?: string; onPreview: (d: PreviewData) => void; onStart: () => void;
}) {
  const last = attempts[attempts.length - 1];
  const best = bestOf(attempts);
  const pressure = test.id === "putt-pressure";
  const lastPutts = last ? pressurePutts(last) : null;
  const bestPutts = pressure
    ? attempts.map(pressurePutts).filter((n): n is number => n !== null).reduce<number | null>((m, n) => (m === null || n < m ? n : m), null)
    : null;
  const history = !last ? null : pressure
    ? `Last ${lastPutts !== null ? `done in ${lastPutts} putts` : `best run ${last.hits} of 10`}${bestPutts !== null && attempts.length > 1 ? ` · Best ${bestPutts} putts` : ""}`
    : `Last ${last.hits}/${last.total}${best && attempts.length > 1 ? ` · Best ${best.hits}/${best.total}` : ""}`;
  const open = () => onPreview({
    eyebrow: test.focus,
    title: test.name,
    sub: test.blurb,
    tag,
    facts: [
      { label: "Putts", value: pressure ? "10 in a row" : String(testBalls(test)) },
      { label: "Pass", value: pressure ? "All 10, no misses" : "Every distance" },
      { label: "Time", value: minutesLabel(roughMinutes(test.blocks)) },
    ],
    history,
    blocks: test.blocks,
    startLabel: last ? "Run again" : "Start test",
    onStart,
  });
  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-card">
      <div className="flex items-start gap-3 p-3.5">
        <IconTile Icon={pressure ? Zap : test.id === "putt-lag" ? ArrowUp : CircleDot} size="sm" className={SOFT_TILE} />
        <div className="min-w-0 flex-1">
          <p className="text-primary type-tag">{test.focus}</p>
          <h2 className="mt-0.5 type-card-sm">{test.name}</h2>
          <p className={cn("mt-1", CARD_SUB)}>{test.blurb}</p>
        </div>
        <button type="button" aria-label="Share test" onClick={() => shareCustomTest(test.name, testBlocks(test.blocks))} className="shrink-0 rounded-full p-2 text-muted-foreground active:text-primary">
          <Share className="h-4 w-4" />
        </button>
      </div>
      {history && (
        <p className="-mt-1 px-3.5 pb-3 text-[13px] font-semibold tabular-nums text-muted-foreground">
          {history}
          {!pressure && last && passedAll(last) && <Check className="ml-0.5 inline h-3.5 w-3.5 text-ok" />}
        </p>
      )}
      <StartRow label={last ? "Run again" : "Start test"} onClick={open} />
    </div>
  );
}

// The start strip at the bottom of a test card. Opens the preview first.
function StartRow({ label, detail, onClick }: { label: string; detail?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-t border-border bg-primary/5 px-3.5 py-2.5 text-left active:bg-primary/10"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Play className="h-3 w-3 fill-current" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-primary">{label}</span>
        {detail && <span className="block truncate text-[13px] text-muted-foreground">{detail}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-primary" />
    </button>
  );
}

// Which lobby rows are open, kept on this device so a row stays open after
// a test. Rows in the same group close each other.
const ROWS_KEY = "range-rat:test-rows";
const ROW_GROUPS = [["yours", "stock", "combines", "progress"], ["stock-range", "stock-putting"]];

function loadOpenRows(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ROWS_KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    const ids = v.filter((x): x is string => typeof x === "string");
    // Older lists could hold several open rows: keep the first of each group.
    return ROW_GROUPS.map((g) => ids.find((x) => g.includes(x))).filter((x): x is string => !!x);
  } catch { return []; }
}

function LobbyRow({ id, open, onToggle, Icon, title, sub, children }: {
  id: string; open: string[]; onToggle: (id: string) => void;
  Icon: React.ComponentType<{ className?: string }>; title: string; sub: string; children: React.ReactNode;
}) {
  const isOpen = open.includes(id);
  return (
    <div className={cn("rounded-[22px] border bg-card", isOpen ? "border-primary/30" : "border-border")}>
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={isOpen}
        className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left active:bg-muted/60 rounded-[22px]"
      >
        <IconTile Icon={Icon} size="sm" className={SOFT_TILE} />
        <span className="min-w-0 flex-1">
          <span className="block type-card-sm">{title}</span>
          <span className={cn("mt-0.5 block truncate", CARD_SUB)}>{sub}</span>
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

// A plain row inside a lobby row (Stock tests: Driving range, Putting): no
// icon, no card, a thin line between rows. Open state shares the lobby's
// list, so it stays open after a test too.
function SubRow({ id, open, onToggle, title, sub, divider = false, children }: {
  id: string; open: string[]; onToggle: (id: string) => void;
  title: string; sub: string; divider?: boolean; children: React.ReactNode;
}) {
  const isOpen = open.includes(id);
  return (
    <div className={cn(divider && "border-t border-border")}>
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={isOpen}
        className="flex min-h-[60px] w-full items-center gap-3 px-1 py-2.5 text-left active:bg-muted/60"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{title}</span>
          <span className={cn("mt-0.5 block truncate", CARD_SUB)}>{sub}</span>
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>
      {isOpen && <div className="pb-3">{children}</div>}
    </div>
  );
}

// The Combine opens its own screen; its lobby asks for Pro before a retake.
function CombineCard({ attempts, isPro }: { attempts: CombineAttempt[]; isPro: boolean }) {
  const navigate = useNavigate();
  const last = attempts[attempts.length - 1];
  const best = attempts.length ? Math.max(...attempts.map((a) => a.overallScore)) : null;
  const locked = !canStartCombine(isPro, attempts.length);
  return (
    <button
      type="button"
      onClick={() => navigate({ to: "/combine" })}
      className="w-full rounded-[20px] bg-primary p-3.5 text-left transition"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-white/10">
          <Trophy className="h-4 w-4 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="type-card-sm text-white">Range Rat Combine</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-white/70">
            {last
              ? `Last ${last.overallScore} · Best ${best}`
              : isPro ? "33 shots, every club, out of 100" : "33 shots, every club. First one free."}
          </p>
        </div>
        {locked ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-gold-border bg-gold-bg px-2 py-0.5">
            <Zap className="h-3 w-3 text-gold" />
            <span className="text-gold type-tag">Pro</span>
          </span>
        ) : (
          <ChevronRight className="h-5 w-5 shrink-0 text-white/70" />
        )}
      </div>
    </button>
  );
}

// "7 Iron · 150 yds · within 10" for the Run again button
function describeConfig(c: TestConfig): string {
  const parts: string[] = [];
  if (ballsFor(c) !== testDef(c.testId).balls) parts.push(`${ballsFor(c)} balls`);
  if (c.testId === "ladder") {
    const r = ladderRungs(c);
    parts.push(`${r[0]} to ${r[r.length - 1]} yds`, `within ${c.window}`);
  } else if (c.testId === "fairway") {
    parts.push(c.club, `${c.window} yd fairway`);
  } else {
    parts.push(c.club, `${c.target} yds`, `within ${c.window}`);
  }
  if (c.monitor) parts.push("monitor");
  return parts.join(" · ");
}

function configOf(a: TestAttempt): TestConfig {
  return {
    testId: a.testId,
    club: a.club,
    clubType: a.clubType,
    target: a.target,
    ...(a.step !== undefined ? { step: a.step } : {}),
    window: a.window,
    monitor: a.monitor,
    balls: a.total,
  };
}

function TestCard({ def, attempts, tag, onPreview, onPick, onRunAgain }: {
  def: TestDef; attempts: TestAttempt[]; tag?: string; onPreview: (d: PreviewData) => void; onPick: () => void; onRunAgain: (c: TestConfig) => void;
}) {
  const last = attempts[attempts.length - 1];
  // Best at the same length as the last test, so 10/10 never beats 27/30
  const best = last
    ? attempts.filter((a) => a.total === last.total).reduce((b, a) => (a.hits > b.hits ? a : b), last)
    : null;
  const history = last ? `Last ${last.hits}/${last.total}${best ? ` · Best ${best.hits}/${best.total}` : ""}` : null;
  const lengths = def.lengths.length > 1
    ? `${def.lengths.slice(0, -1).join(", ")} or ${def.lengths[def.lengths.length - 1]}`
    : String(def.lengths[0]);
  const Icon = def.id === "fairway" ? Target : def.id === "ladder" ? ArrowUp : Crosshair;

  // Card tap: what the test is, then on to setup.
  const openAbout = () => onPreview({
    eyebrow: def.focus,
    title: def.name,
    sub: def.blurb,
    tag,
    facts: [
      { label: "Balls", value: lengths },
      { label: "Pass", value: `${Math.round(def.passPct * 100)}% in` },
      { label: "You pick", value: def.id === "fairway" ? "Club and fairway" : def.id === "ladder" ? "Wedge and rungs" : "Club and target" },
      { label: "Time", value: `Up to ${roughMinutes([{ balls: def.balls }])} min` },
    ],
    history,
    startLabel: "Set up test",
    onStart: onPick,
  });

  // Run again: the exact setup from last time, read only.
  const openRunAgain = () => {
    const c = configOf(last!);
    const balls = ballsFor(c);
    const facts: PreviewFact[] = [{ label: "Club", value: c.club }];
    if (c.testId === "ladder") {
      const r = ladderRungs(c);
      facts.push({ label: "Rungs", value: `${r[0]} to ${r[r.length - 1]} yds` });
    } else if (c.testId === "stock" && c.target !== null) {
      facts.push({ label: "Target", value: `${c.target} yds` });
    }
    facts.push(
      { label: c.testId === "fairway" ? "Fairway" : "Window", value: c.testId === "fairway" ? `${c.window} yds wide` : `Within ${c.window} yds` },
      { label: "Balls", value: String(balls) },
      { label: "Pass", value: `${passMark(def, balls)} of ${balls}` },
      { label: "Entry", value: c.monitor ? "Launch monitor" : "Range" },
      { label: "Time", value: minutesLabel(roughMinutes([{ balls }])) },
    );
    onPreview({
      eyebrow: "Same as last time",
      title: def.name,
      sub: def.blurb,
      tag,
      facts,
      history,
      startLabel: "Start test",
      onStart: () => onRunAgain(c),
    });
  };

  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-card">
      <button type="button" onClick={openAbout} className="w-full p-3.5 text-left transition active:bg-muted/60">
        <div className="flex items-start gap-3">
          <IconTile Icon={Icon} size="sm" className={SOFT_TILE} />
          <div className="min-w-0 flex-1">
            <p className="text-primary type-tag">{def.focus}</p>
            <h2 className="mt-0.5 type-card-sm">{def.name}</h2>
            <p className={cn("mt-1", CARD_SUB)}>{def.blurb}</p>
          </div>
          <ChevronRight className="mt-2 h-5 w-5 shrink-0 text-muted-foreground" />
        </div>
        {history && (
          <p className="mt-2 pl-12 text-[13px] font-semibold tabular-nums text-muted-foreground">{history}</p>
        )}
      </button>
      {/* Same setup as last time, straight into ball 1 */}
      {last && <StartRow label="Run again" detail={describeConfig(configOf(last))} onClick={openRunAgain} />}
    </div>
  );
}

// ─── Your tests (Build a test) ────────────────────────────────────────────────

// Share a test as a link. With a result it becomes a challenge: the score
// travels in the link (like the Combine's), so it is never labeled verified.
async function shareCustomTest(name: string, blocks: PracticeBlock[], score?: { hits: number; total: number }) {
  const { result, code } = await shareSession(name, blocks, loadProfileName(), {
    query: score ? `test=1&s=${score.hits}-${score.total}` : "test=1",
    message: (sender, title) => score
      ? `I scored ${score.hits} of ${score.total} on my Range Rat test, ${title}. Can you beat it?`
      : `${sender ? `${sender} sent you` : "Here's"} a range test on Range Rat: ${title}. Can you pass it?`,
  });
  if (result === "cancelled") return;
  if (result === "failed") {
    toast.error("Couldn't create the share link. Check your connection and try again.");
    return;
  }
  if (result === "copied") toast.success("Link copied. Send it to anyone.");
  track("test_shared", { test: "custom", with_score: !!score, code });
}

function YourTests({ custom, isPro, onPreview }: { custom: CustomProps; isPro: boolean; onPreview: (d: PreviewData) => void }) {
  const navigate = useNavigate();
  const [proOpen, setProOpen] = useState(false);
  const locked = !isPro && atFreeTestLimit(custom.tests);
  return (
    <div className="space-y-3">
      {custom.tests.map((t) => (
        <CustomTestCard
          key={t.id}
          test={t}
          attempts={custom.attempts.filter((a) => a.testId === t.id)}
          tag={isPro ? undefined : "Free"}
          onPreview={onPreview}
          onStart={() => custom.onStart(t)}
          onDelete={() => custom.onDelete(t.id)}
        />
      ))}
      <button
        type="button"
        onClick={() => (locked ? setProOpen(true) : navigate({ to: "/custom-session", search: { mode: "test" } }))}
        className="w-full rounded-[22px] border-2 border-dashed border-border px-4 py-4 text-left active:bg-muted"
      >
        <span className="flex items-center gap-2 text-[15px] font-bold">
          {locked ? <Zap className="h-4 w-4 text-gold" /> : <Plus className="h-4 w-4 text-primary" />}
          Build a test
        </span>
        <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">
          {custom.tests.length === 0
            ? "Make your own combine: pick the clubs, balls and pass mark for each block. Track it over time and challenge friends."
            : isPro ? "Build as many as you want." : `Free accounts build ${FREE_TEST_LIMIT} test. Pro is unlimited.`}
        </span>
      </button>
      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
        feature="Custom tests"
        reason={`Free accounts can build ${FREE_TEST_LIMIT} test. Go Pro to build as many as you want, or remove yours to make a new one.`}
      />
    </div>
  );
}

function CustomTestCard({ test, attempts, tag, onPreview, onStart, onDelete }: {
  test: CustomTest; attempts: CustomTestAttempt[]; tag?: string; onPreview: (d: PreviewData) => void; onStart: () => void; onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const last = attempts[attempts.length - 1];
  const best = bestOf(attempts);
  const balls = testBalls(test);
  const from = isOwnTest(test) ? "Your test" : test.sharedBy ? `From ${test.sharedBy}` : "Shared test";
  const open = () => onPreview({
    eyebrow: from,
    title: test.name,
    tag,
    facts: [
      { label: "Blocks", value: String(test.blocks.length) },
      { label: "Balls", value: String(balls) },
      { label: "Pass", value: "Every block" },
      { label: "Time", value: minutesLabel(roughMinutes(test.blocks)) },
    ],
    history: last
      ? `Last ${last.hits}/${last.total}${best && attempts.length > 1 ? ` · Best ${best.hits}/${best.total}` : ""} (${blocksPassed(last)} of ${last.blocks.length} blocks passed)`
      : null,
    blocks: test.blocks,
    startLabel: last ? "Run again" : "Start test",
    onStart,
  });
  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-card">
      <div className="flex items-start gap-3 p-3.5">
        <IconTile Icon={ClipboardCheck} size="sm" className={SOFT_TILE} />
        <div className="min-w-0 flex-1">
          <p className="text-primary type-tag">{from}</p>
          <h2 className="mt-0.5 truncate type-card-sm">{test.name}</h2>
          <p className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">
            {test.blocks.length} block{test.blocks.length !== 1 ? "s" : ""} · {balls} balls · Pass every block
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          {confirm ? (
            <div className="flex gap-1">
              <button type="button" onClick={() => { setConfirm(false); onDelete(); }} className="rounded-full bg-destructive px-3 py-1 text-[13px] font-bold text-white active:opacity-80">Remove</button>
              <button type="button" onClick={() => setConfirm(false)} className="rounded-full border border-border px-3 py-1 text-[13px] font-bold text-muted-foreground active:bg-muted">Keep</button>
            </div>
          ) : (
            <>
              <button type="button" aria-label="Share test" onClick={() => shareCustomTest(test.name, testBlocks(test.blocks))} className="rounded-full p-2 text-muted-foreground active:text-primary">
                <Share className="h-4 w-4" />
              </button>
              <button type="button" aria-label="Remove test" onClick={() => setConfirm(true)} className="rounded-full p-2 text-muted-foreground active:text-destructive">
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>
      {last && (
        <p className="-mt-1 px-3.5 pb-3 text-[13px] font-semibold tabular-nums text-muted-foreground">
          Last <span className="text-foreground">{last.hits}/{last.total}</span>
          {passedAll(last) && <Check className="ml-0.5 inline h-3.5 w-3.5 text-ok" />}
          {best && attempts.length > 1 && <> · Best <span className="text-primary">{best.hits}/{best.total}</span></>}
          <span className="ml-1 font-medium">({blocksPassed(last)} of {last.blocks.length} blocks passed)</span>
        </p>
      )}
      <StartRow label={last ? "Run again" : "Start test"} onClick={open} />
    </div>
  );
}

function CustomResultsView({ attempt, run, attempts, isPro, onAgain, onDone }: {
  attempt: CustomTestAttempt; run: CustomRun; attempts: CustomTestAttempt[]; isPro: boolean; onAgain: () => void; onDone: () => void;
}) {
  const allPassed = passedAll(attempt);
  const nPassed = blocksPassed(attempt);
  const earlier = attempts.filter((a) => a.id !== attempt.id && a.total === attempt.total);
  const prevBest = bestOf(earlier);
  const isPb = !!prevBest && bestOf([prevBest, attempt]) === attempt;
  const prev = earlier[earlier.length - 1];
  const diff = prev ? attempt.hits - prev.hits : null;
  const ch = run.challenge && run.challenge.total === attempt.total ? run.challenge : null;
  const who = ch?.sender || "them";
  const [showPro, setShowPro] = useState(false);
  const isCombine = attempt.testId === PUTTING_COMBINE_ID;
  const putts = attempt.testId === "putt-pressure" ? pressurePutts(attempt) : null;

  return (
    <AppShell showBack onBack={onDone}>
      <div className="pb-36">
        <p className="pt-2 text-muted-foreground type-label">{attempt.name}</p>

        <div className="mt-3 flex items-end gap-4">
          <span className="font-stats text-[84px] leading-none tabular-nums text-primary">
            {isCombine ? combineScore(attempt) : attempt.hits}<span className="text-muted-foreground/60">/{isCombine ? 100 : attempt.total}</span>
          </span>
          <div className="pb-2">
            <span className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 type-chip",
              allPassed ? "bg-ok/15 text-ok" : "bg-muted text-muted-foreground",
            )}>
              {isCombine ? "Score" : allPassed ? <><Check className="h-3.5 w-3.5" /> Passed</> : "Not passed"}
            </span>
            {isPb && (
              <p className="mt-1.5 flex items-center gap-1 text-[13px] font-bold text-gold"><Trophy className="h-3.5 w-3.5" /> New best</p>
            )}
          </div>
        </div>
        {putts !== null && (
          <p className="mt-2 text-[17px] font-bold">10 in a row, done in {putts} putts.</p>
        )}
        <p className="mt-2 text-[15px] text-muted-foreground">
          {isCombine ? `${attempt.hits} of ${attempt.total} putts counted` : `${pctOf(attempt)}%`} · passed {nPassed} of {attempt.blocks.length} block{attempt.blocks.length !== 1 ? "s" : ""}
          {diff !== null && diff !== 0 && <> · <span className={diff > 0 ? "text-ok font-semibold" : "font-semibold"}>{diff > 0 ? `+${diff}` : diff} vs last time</span></>}
          {diff === 0 && <> · same as last time</>}
        </p>

        {ch && (
          <div className="mt-4 rounded-2xl border border-gold-border bg-gold-bg px-4 py-3">
            <p className="text-[15px] font-bold">
              {attempt.hits > ch.hits ? `You beat ${who} by ${attempt.hits - ch.hits}.` : attempt.hits === ch.hits ? `You tied ${who}.` : `${ch.sender || "They"} won by ${ch.hits - attempt.hits}.`}
            </p>
            <p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">{ch.sender || "Their score"}: {ch.hits}/{ch.total} · You: {attempt.hits}/{attempt.total}</p>
          </div>
        )}

        <div className="mt-4 rounded-2xl border border-border bg-card px-4 py-1">
          {attempt.blocks.map((b, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-border py-3 last:border-b-0">
              <span className="w-5 shrink-0 font-stats text-[16px] tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold">{b.club}</p>
                <p className="truncate text-[13px] text-muted-foreground">{b.target || b.cue} · pass {b.need}</p>
              </div>
              <p className="shrink-0 text-[15px] font-bold tabular-nums">{b.hits}/{b.balls}</p>
              <span className={cn(
                "w-[58px] shrink-0 rounded-full py-1 text-center type-chip",
                blockPassed(b) ? "bg-ok/15 text-ok" : "bg-muted text-muted-foreground",
              )}>
                {blockPassed(b) ? "Pass" : "Miss"}
              </span>
            </div>
          ))}
        </div>

        {!isPro && (
          <button
            type="button"
            onClick={() => setShowPro(true)}
            className="mt-4 w-full flex items-center gap-3 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5 text-left active:opacity-80"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold-border">
              <Zap className="h-4 w-4 text-gold" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold">Is it getting better?</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Pro tracks every run of your tests: trend, best and history.</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => shareCustomTest(attempt.name, run.blocks, { hits: attempt.hits, total: attempt.total })}
          className="mt-4 w-full flex items-center justify-center gap-2 rounded-[14px] border border-primary/40 bg-primary/5 py-3.5 text-primary active:opacity-80 type-button"
        >
          <Share className="h-4 w-4" /> {ch ? "Send it back" : "Challenge a friend"}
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
      <ProModal
        open={showPro}
        onClose={() => setShowPro(false)}
        feature="test_history"
        reason="Pro saves every run of your tests and shows your trend over time, so you know the work is paying off."
      />
    </AppShell>
  );
}

// Pro: trend per custom test, % of balls hit, one point per run.
export function CustomTestProgress({ attempts }: { attempts: CustomTestAttempt[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, CustomTestAttempt[]>();
    for (const a of attempts) map.set(a.testId, [...(map.get(a.testId) ?? []), a]);
    return [...map.entries()].sort((a, b) => b[1][b[1].length - 1].completedAt.localeCompare(a[1][a[1].length - 1].completedAt));
  }, [attempts]);
  const [key, setKey] = useState<string | null>(null);
  const active = groups.find(([k]) => k === key) ?? groups[0];
  if (!active) return null;
  const [, list] = active;
  const latest = list[list.length - 1];
  const pcts = list.map(pctOf);
  const recent = pcts.slice(-5);
  const avgRecent = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
  const passes = list.filter(passedAll).length;
  return (
    <div className="mt-3 space-y-3">
      {groups.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {groups.map(([k, l]) => (
            <PillBtn key={k} active={k === active[0]} onClick={() => setKey(k)}>{l[l.length - 1].name}</PillBtn>
          ))}
        </div>
      )}
      <div className="rounded-[22px] border border-border bg-card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-[15px] font-bold">{latest.name}</p>
          <p className="shrink-0 text-[13px] font-semibold text-muted-foreground">% hit</p>
        </div>
        <TrendChart points={pcts.slice(-12)} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          <MiniStat label="Runs" value={String(list.length)} />
          <MiniStat label="Last 5 avg" value={`${avgRecent}%`} />
          <MiniStat label="Passed" value={`${passes} of ${list.length}`} />
        </div>
      </div>
      <div className="rounded-[22px] border border-border bg-card overflow-hidden">
        <p className="px-4 pt-3.5 pb-2 text-[15px] font-bold">History</p>
        {[...list].reverse().slice(0, 10).map((a) => (
          <div key={a.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">
                {new Date(a.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                <span className="ml-2 text-[13px] font-medium text-muted-foreground">{blocksPassed(a)} of {a.blocks.length} blocks</span>
              </p>
            </div>
            <span className="font-stats text-[22px] leading-none tabular-nums">{a.hits}/{a.total}</span>
            {passedAll(a) && <Check className="h-4 w-4 text-ok" />}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Setup ────────────────────────────────────────────────────────────────────

const FALLBACK_CLUBS: Record<TestId, { name: string; type: string }[]> = {
  stock: [{ name: "7 Iron", type: "iron" }],
  ladder: [{ name: "Wedge", type: "wedge" }],
  fairway: [{ name: "Driver", type: "driver" }],
};

function clubsFor(testId: TestId, bag: Club[]): Club[] {
  const playable = sortForYardages(bag);
  if (testId === "ladder") {
    const wedges = playable.filter((c) => c.type === "wedge" || c.ironNumber === 10);
    return wedges;
  }
  if (testId === "fairway") {
    // Longest first: driver, woods, hybrids, then long irons
    return [...playable].reverse().filter((c) => c.type !== "wedge");
  }
  return playable;
}

function defaultTarget(club: { id?: string; type: string; name: string }, yardages: YardageMap): number {
  const saved = club.id ? yardages[club.id]?.fullSwing : null;
  if (saved) return saved;
  if (club.type === "wedge") return 100;
  if (club.type === "hybrid") return 180;
  if (club.type === "wood") return 200;
  if (club.type === "driver") return 230;
  return 150;
}

// Ladder starts at the shortest saved wedge number (half swings first)
function defaultLadderStart(wedges: Club[], yardages: YardageMap): number {
  const nums = wedges.flatMap((c) => {
    const y = yardages[c.id];
    return y ? [y.halfSwing, y.threeQuarterSwing, y.fullSwing].filter((n): n is number => !!n) : [];
  });
  if (nums.length === 0) return 50;
  return Math.max(20, Math.round(Math.min(...nums) / 5) * 5);
}

function SetupView({ testId, onBack, onStart }: { testId: TestId; onBack: () => void; onStart: (c: TestConfig) => void }) {
  const def = testDef(testId);
  const [bag, setBag] = useState<Club[] | null>(null);
  const [yardages, setYardages] = useState<YardageMap>({});
  useEffect(() => {
    Promise.all([fetchPlayableBag(), fetchYardages()])
      .then(([b, y]) => { setBag(b); setYardages(y); })
      .catch(() => setBag([]));
  }, []);

  const clubs = useMemo(() => {
    const fromBag = bag ? clubsFor(testId, bag) : [];
    return fromBag.length > 0
      ? fromBag.map((c) => ({ id: c.id, name: c.name, type: c.type }))
      : FALLBACK_CLUBS[testId].map((c) => ({ id: undefined as string | undefined, ...c }));
  }, [bag, testId]);

  const [clubIdx, setClubIdx] = useState(0);
  const club = clubs[Math.min(clubIdx, clubs.length - 1)];
  const [target, setTarget] = useState<number | null>(null);
  const [step, setStep] = useState(10);
  const [win, setWin] = useState<number | null>(null);
  const [balls, setBalls] = useState(def.balls);
  const [monitor, setMonitor] = useState<boolean>(() => {
    try { return localStorage.getItem(MONITOR_KEY) === "true"; } catch { return false; }
  });
  const chooseMonitor = (on: boolean) => {
    setMonitor(on);
    try { localStorage.setItem(MONITOR_KEY, String(on)); } catch {}
  };

  // Defaults follow the club until the golfer changes them
  const ready = bag !== null;
  const effectiveTarget = target ?? (testId === "ladder"
    ? defaultLadderStart(bag ? clubsFor("ladder", bag) : [], yardages)
    : defaultTarget(club, yardages));
  const effectiveWindow = win ?? defaultWindow(testId, club);

  const pickClub = (i: number) => { setClubIdx(i); if (testId === "stock") setTarget(null); setWin(null); };

  const config: TestConfig = {
    testId,
    club: club.name,
    clubType: club.type,
    target: testId === "fairway" ? null : effectiveTarget,
    ...(testId === "ladder" ? { step } : {}),
    window: effectiveWindow,
    monitor,
    balls,
  };

  return (
    <AppShell showBack onBack={onBack}>
      <div className="pb-36">
        <p className="pt-2 text-muted-foreground type-label">{def.focus}</p>
        <h1 className="mt-2 type-title">{def.name}</h1>
        <p className="mt-3 text-[15px] text-muted-foreground">{def.blurb}</p>

        <Section label={testId === "ladder" ? "Wedge" : "Club"}>
          {!ready ? (
            <div className="h-10 rounded-full bg-muted animate-pulse" />
          ) : (
            <div className="flex flex-wrap gap-2">
              {clubs.map((c, i) => (
                <PillBtn key={`${c.name}-${i}`} active={c === club} onClick={() => pickClub(i)}>{c.name}</PillBtn>
              ))}
            </div>
          )}
          {testId === "ladder" && <p className="mt-2 text-[13px] text-muted-foreground">Use whichever wedge fits each rung. This just labels your results.</p>}
        </Section>

        {testId === "stock" && (
          <Section label="Target carry">
            <Stepper value={effectiveTarget} unit="yds" step={1} min={30} max={320} onChange={setTarget} typeable typeLabel="What yardage do you want to carry to?" />
            <p className="mt-2 text-[13px] text-muted-foreground">
              {club.id && yardages[club.id]?.fullSwing ? "From your saved full swing yardage." : "Set it to your stock carry with this club."} Tap the number to type any yardage.
            </p>
          </Section>
        )}

        {testId === "ladder" && (
          <>
            <Section label="First rung">
              <Stepper value={effectiveTarget} unit="yds" step={5} min={20} max={150} onChange={setTarget} />
            </Section>
            <Section label="Step between rungs">
              <Stepper value={step} unit="yds" step={5} min={5} max={20} onChange={setStep} />
              <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
                Rungs: {ladderRungs({ target: effectiveTarget, step }).join(", ")} yds. {ballsPerRung({ testId, balls })} balls each.
              </p>
            </Section>
          </>
        )}

        <Section label={testId === "fairway" ? "Fairway width" : "Window"}>
          <Stepper
            value={effectiveWindow}
            unit={testId === "fairway" ? "yds wide" : "yds from pin"}
            step={testId === "fairway" ? 5 : 1}
            min={testId === "fairway" ? 15 : 2}
            max={testId === "fairway" ? 60 : 30}
            onChange={setWin}
          />
          {testId === "stock" && (
            <div className="mt-3">
              <DispersionTarget radius={effectiveWindow} yards={effectiveTarget} />
            </div>
          )}
          <p className="mt-2 text-[13px] text-muted-foreground">
            {testId === "fairway"
              ? "Pick two markers on the range about this far apart. A typical fairway is 30 to 35 yards."
              : "A ball counts if it finishes this close to the target. Tighten it as you improve."}
          </p>
        </Section>

        <Section label="Length">
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${def.lengths.length}, minmax(0, 1fr))` }}>
            {def.lengths.map((n) => (
              <PillBtn key={n} active={balls === n} onClick={() => setBalls(n)} block>{n} balls</PillBtn>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {balls === def.balls
              ? "Full length. The truest read on your consistency."
              : `A quick check. Each ball is ${Math.round(100 / balls)}% of your score, so ${def.balls} balls gives a truer number.`}
          </p>
        </Section>

        <Section label="Where are you hitting?">
          <div className="grid grid-cols-2 gap-2">
            <PillBtn active={!monitor} onClick={() => chooseMonitor(false)} block>At the range</PillBtn>
            <PillBtn active={monitor} onClick={() => chooseMonitor(true)} block>Launch monitor</PillBtn>
          </div>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {monitor
              ? `Type carry${testId === "fairway" ? " (optional)" : ""} and offline for each ball. You also get carry spread and bias.`
              : "Tap where each ball finished. One tap per ball."}
          </p>
        </Section>

        <div className="mt-6 rounded-2xl border border-border bg-muted/40 px-4 py-3">
          <p className="text-[15px] font-semibold">
            Pass: {passMark(def, balls)} of {balls} {testId === "fairway" ? `in a ${effectiveWindow} yd fairway` : `within ${effectiveWindow} yds`}.
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">No mulligans. Every ball counts.</p>
        </div>
      </div>

      <BottomBar>
        <button
          type="button"
          disabled={!ready}
          onClick={() => onStart(config)}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 disabled:opacity-40 type-button"
        >
          Start test
        </button>
      </BottomBar>
    </AppShell>
  );
}

// ─── Run ──────────────────────────────────────────────────────────────────────

function RunView({ initial, onFinish, onQuit }: { initial: ActiveRun; onFinish: (r: ActiveRun) => void; onQuit: () => void }) {
  const { config } = initial;
  const def = testDef(config.testId);
  const [shots, setShots] = useState<TestShot[]>(initial.shots);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [flash, setFlash] = useState<{ key: number; text: string; good: boolean } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (flashTimer.current) clearTimeout(flashTimer.current); }, []);

  // Keep the screen on during a test, like the practice runner
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, []);

  const idx = shots.length;
  const total = ballsFor(config);
  const perRung = ballsPerRung(config);
  const target = targetFor(config, idx);
  const hits = shots.filter((s) => s.result === "in").length;
  const setStart = Math.floor(Math.min(idx, total - 1) / SET_SIZE) * SET_SIZE;
  const currentSet = shots.slice(setStart, setStart + SET_SIZE);
  const setLen = Math.min(SET_SIZE, total - setStart);
  const rung = config.testId === "ladder" ? Math.floor(idx / perRung) : 0;

  const record = (shot: TestShot) => {
    const next = [...shots, shot];
    if (next.length >= total) {
      onFinish({ config, shots: next });
      return;
    }
    setShots(next);
    saveActiveRun({ config, shots: next });
    // Set break: show the set's score when one finishes
    let text = shot.result === "in" ? "In" : RESULT_LABELS[shot.result];
    if (next.length % SET_SIZE === 0) {
      const setHits = next.slice(-SET_SIZE).filter((s) => s.result === "in").length;
      text = `Set ${next.length / SET_SIZE} done: ${setHits} of ${SET_SIZE}`;
    } else if (config.testId === "ladder" && next.length % perRung === 0) {
      text = `Next rung: ${targetFor(config, next.length)} yds`;
    }
    if (flashTimer.current) clearTimeout(flashTimer.current);
    setFlash({ key: next.length, text, good: shot.result === "in" });
    flashTimer.current = setTimeout(() => setFlash(null), 1400);
    try { navigator.vibrate?.(12); } catch {}
  };

  const undo = () => {
    if (shots.length === 0) return;
    const next = shots.slice(0, -1);
    setShots(next);
    saveActiveRun({ config, shots: next });
    setFlash(null);
  };

  return (
    <AppShell showBack onBack={() => setConfirmQuit(true)}>
      <div className="-mx-4 h-1 overflow-hidden bg-muted" style={{ width: "calc(100% + 2rem)" }}>
        <div className="h-full bg-primary transition-all duration-300" style={{ width: `${(idx / total) * 100}%` }} />
      </div>

      <div className="pt-4 pb-40">
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground tabular-nums type-label">
            Ball {idx + 1} of {total}
          </p>
          <span className="rounded-full border border-border bg-muted px-3 py-1 text-muted-foreground type-chip">
            {def.name}
          </span>
        </div>

        {/* Target card */}
        <div className="mt-3 rounded-2xl border border-border bg-card px-5 py-4">
          <div className="flex items-end justify-between gap-3">
            <div className="flex items-baseline gap-2">
              {target !== null ? (
                <>
                  <span key={target} className="font-stats text-[56px] leading-none tabular-nums text-primary motion-safe:animate-in motion-safe:fade-in duration-300">{target}</span>
                  <span className="text-muted-foreground type-button">yds</span>
                </>
              ) : (
                <span className="font-stats text-[44px] leading-none text-primary">{config.club}</span>
              )}
            </div>
            <div className="text-right">
              <p className="font-stats text-[36px] leading-none tabular-nums">{hits}<span className="text-muted-foreground">/{idx}</span></p>
              <p className="text-muted-foreground type-label">In so far</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {target !== null && <Chip>{config.club}</Chip>}
            <Chip>{windowLabel(config.testId, config.window)}</Chip>
            {config.testId === "ladder" && <Chip>Rung {Math.min(rung + 1, LADDER_RUNGS)} of {LADDER_RUNGS}</Chip>}
          </div>

          {/* Current set of 10 */}
          <div className="mt-4">
            <p className="text-muted-foreground mb-1.5 type-label">
              Set {setStart / SET_SIZE + 1} of {Math.ceil(total / SET_SIZE)}
            </p>
            <div className="flex gap-1.5">
              {Array.from({ length: setLen }, (_, i) => {
                const s = currentSet[i];
                return (
                  <span
                    key={i}
                    className={cn(
                      "h-2.5 flex-1 rounded-full",
                      !s ? (setStart + i === idx ? "bg-primary/30" : "bg-muted") : s.result === "in" ? "bg-ok" : "bg-destructive/60",
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {config.monitor
          ? <MonitorEntry key={idx} config={config} target={target} onLog={record} />
          : <TapPad testId={config.testId} onTap={(result) => record({ target, result })} />}
      </div>

      <BottomBar>
        {flash && (
          <div
            key={flash.key}
            role="status"
            className={cn(
              "mb-2 flex items-center justify-center gap-2 rounded-[14px] py-2 text-[15px] font-bold motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200",
              flash.good ? "bg-ok/15 text-ok" : "bg-muted text-foreground",
            )}
          >
            {flash.good && <Check className="h-4 w-4" />}
            Ball {flash.key}: {flash.text}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={idx === 0}
            onClick={undo}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-[14px] border border-border bg-card py-3.5 text-muted-foreground disabled:opacity-30 active:bg-muted type-chip"
          >
            <Undo2 className="h-4 w-4" /> Undo
          </button>
          <button
            type="button"
            onClick={() => setConfirmQuit(true)}
            className="flex flex-1 items-center justify-center rounded-[14px] border border-border bg-card py-3.5 text-muted-foreground active:bg-muted type-chip"
          >
            End test
          </button>
        </div>
      </BottomBar>

      {confirmQuit && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 px-4 pb-8" onClick={(e) => { if (e.target === e.currentTarget) setConfirmQuit(false); }}>
          <div className="w-full max-w-[430px] rounded-[24px] bg-background p-5">
            <p className="type-card">End this test?</p>
            <p className="mt-2 text-[15px] text-muted-foreground">
              Tests only count when every ball is hit, so this one won't be saved.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmQuit(false)} className="flex-1 h-12 rounded-[14px] bg-primary text-primary-foreground type-button">Keep going</button>
              <button type="button" onClick={onQuit} className="flex-1 h-12 rounded-[14px] border border-border text-destructive type-button">End test</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

// Compass pad: where did the ball finish relative to the window?
function TapPad({ testId, onTap }: { testId: TestId; onTap: (r: ShotResult) => void }) {
  const inLabel = testId === "fairway" ? "Fairway" : "In";
  if (testId === "fairway") {
    return (
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <PadBtn onClick={() => onTap("left")} Icon={ArrowLeft}>Left</PadBtn>
        <PadBtn primary onClick={() => onTap("in")} Icon={Check}>{inLabel}</PadBtn>
        <PadBtn onClick={() => onTap("right")} Icon={ArrowRight}>Right</PadBtn>
      </div>
    );
  }
  return (
    <div className="mt-4 grid grid-cols-3 gap-2.5">
      <span />
      <PadBtn onClick={() => onTap("long")} Icon={ArrowUp}>Long</PadBtn>
      <span />
      <PadBtn onClick={() => onTap("left")} Icon={ArrowLeft}>Left</PadBtn>
      <PadBtn primary onClick={() => onTap("in")} Icon={Check}>{inLabel}</PadBtn>
      <PadBtn onClick={() => onTap("right")} Icon={ArrowRight}>Right</PadBtn>
      <span />
      <PadBtn onClick={() => onTap("short")} Icon={ArrowDown}>Short</PadBtn>
      <span />
    </div>
  );
}

function PadBtn({ children, onClick, Icon, primary }: { children: React.ReactNode; onClick: () => void; Icon: React.ComponentType<{ className?: string }>; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-[92px] flex-col items-center justify-center gap-1 rounded-[20px] border transition select-none type-button",
        primary
          ? "border-ok bg-ok text-white shadow-[0_10px_24px_-12px_rgba(0,0,0,0.45)]"
          : "border-border bg-card text-foreground active:bg-muted",
      )}
    >
      <Icon className={primary ? "h-7 w-7" : "h-5 w-5 text-muted-foreground"} />
      {children}
    </button>
  );
}

function MonitorEntry({ config, target, onLog }: { config: TestConfig; target: number | null; onLog: (s: TestShot) => void }) {
  const carryRef = useRef<HTMLInputElement>(null);
  const [carry, setCarry] = useState("");
  const [offline, setOffline] = useState("");
  const [side, setSide] = useState<"L" | "R">("R");
  useEffect(() => { carryRef.current?.focus({ preventScroll: true }); }, []);

  const needCarry = config.testId !== "fairway";
  const carryNum = carry.trim() === "" ? undefined : Number(carry);
  const offNum = offline.trim() === "" ? undefined : Number(offline) * (side === "L" ? -1 : 1);
  const valid = (!needCarry || (carryNum !== undefined && carryNum > 0 && carryNum < 450))
    && (carryNum === undefined || Number.isFinite(carryNum))
    && (offNum === undefined || Number.isFinite(offNum))
    && (needCarry || offNum !== undefined);
  const preview = valid ? classifyMonitorShot(config.testId, target, config.window, carryNum, offNum) : null;

  const log = () => {
    if (!valid || !preview) return;
    onLog({
      target,
      result: preview,
      ...(carryNum !== undefined ? { carry: carryNum } : {}),
      ...(offNum !== undefined ? { offline: offNum } : {}),
    });
  };

  return (
    <div className="mt-5 space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="rounded-2xl border border-border bg-card px-4 py-3">
          <span className="text-muted-foreground type-label">Carry{needCarry ? "" : " (optional)"}</span>
          <input
            ref={carryRef}
            inputMode="decimal"
            value={carry}
            onChange={(e) => setCarry(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder={target ? String(target) : "yds"}
            className="mt-1 w-full bg-transparent font-stats text-[34px] leading-none tabular-nums outline-none placeholder:text-muted-foreground/40"
          />
        </label>
        <div className="rounded-2xl border border-border bg-card px-4 py-3">
          <span className="text-muted-foreground type-label">Offline</span>
          <div className="mt-1 flex items-center gap-2">
            <input
              inputMode="decimal"
              value={offline}
              onChange={(e) => setOffline(e.target.value.replace(/[^0-9.]/g, ""))}
              onKeyDown={(e) => { if (e.key === "Enter") log(); }}
              placeholder="0"
              className="w-full min-w-0 bg-transparent font-stats text-[34px] leading-none tabular-nums outline-none placeholder:text-muted-foreground/40"
            />
            <div className="flex shrink-0 overflow-hidden rounded-[10px] border border-border">
              {(["L", "R"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSide(s)}
                  className={cn("px-2.5 py-1.5 text-[13px] font-bold", side === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        disabled={!valid}
        onClick={log}
        className={cn(
          "h-14 w-full rounded-[14px] transition-colors disabled:opacity-40 type-button",
          preview === "in" ? "bg-ok text-white" : "bg-primary text-primary-foreground",
        )}
      >
        {preview ? `Log ball: ${preview === "in" ? (config.testId === "fairway" ? "Fairway" : "In") : RESULT_LABELS[preview]}` : "Log ball"}
      </button>
    </div>
  );
}

// ─── Results ──────────────────────────────────────────────────────────────────

function ResultsView({ attempt, attempts, isPro, onAgain, onDone }: {
  attempt: TestAttempt; attempts: TestAttempt[]; isPro: boolean; onAgain: () => void; onDone: () => void;
}) {
  const def = testDef(attempt.testId);
  const s = summarize(attempt.shots, attempt.testId);
  const mark = passMark(def, attempt.total);
  const passed = attempt.hits >= mark;
  // Best and "vs last time" only compare tests of the same length
  const same = attempts.filter((a) => attemptKey(a) === attemptKey(attempt) && a.total === attempt.total && a.id !== attempt.id);
  const prevBest = same.reduce((b, a) => Math.max(b, a.hits), -1);
  const isPb = same.length > 0 && attempt.hits > prevBest;
  const prev = same[same.length - 1];
  const diff = prev ? attempt.hits - prev.hits : null;
  const pattern = missPattern(s.misses);
  const tip = missTip(s.misses);
  const [showPro, setShowPro] = useState(false);

  return (
    <AppShell showBack onBack={onDone}>
      <div className="pb-36">
        <p className="pt-2 text-muted-foreground type-label">{def.name} · {attempt.club}</p>

        <div className="mt-3 flex items-end gap-4">
          <span className="font-stats text-[84px] leading-none tabular-nums text-primary">
            {attempt.hits}<span className="text-muted-foreground/60">/{attempt.total}</span>
          </span>
          <div className="pb-2">
            <span className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 type-chip",
              passed ? "bg-ok/15 text-ok" : "bg-muted text-muted-foreground",
            )}>
              {passed ? <><Check className="h-3.5 w-3.5" /> Passed</> : `Pass is ${mark}`}
            </span>
            {isPb && (
              <p className="mt-1.5 flex items-center gap-1 text-[13px] font-bold text-gold"><Trophy className="h-3.5 w-3.5" /> New best</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-[15px] text-muted-foreground">
          {s.pct}% {attempt.testId === "fairway" ? `in a ${attempt.window} yd fairway` : `within ${attempt.window} yds`}
          {diff !== null && diff !== 0 && <> · <span className={diff > 0 ? "text-ok font-semibold" : "font-semibold"}>{diff > 0 ? `+${diff}` : diff} vs last time</span></>}
          {diff === 0 && <> · same as last time</>}
        </p>

        {/* Sets */}
        <div className="mt-5 grid gap-2.5" style={{ gridTemplateColumns: `repeat(${s.sets.length}, minmax(0, 1fr))` }}>
          {s.sets.map((set, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card p-3 text-center">
              <p className="text-muted-foreground type-label">Set {i + 1}</p>
              <p className="mt-1 font-stats text-[30px] leading-none tabular-nums">{set.hits}<span className="text-muted-foreground/60 text-[20px]">/{set.total}</span></p>
            </div>
          ))}
        </div>

        {/* Ladder: rung by rung */}
        {attempt.testId === "ladder" && <LadderBreakdown attempt={attempt} />}

        {/* Miss compass */}
        <div className="mt-4 rounded-2xl border border-border bg-card p-4">
          <p className="text-muted-foreground type-label">Where the misses went</p>
          <MissCompass misses={s.misses} hits={s.hits} fairway={attempt.testId === "fairway"} />
          {pattern && <p className="mt-3 text-[15px] font-semibold">{pattern}</p>}
          {tip && <p className="mt-1 text-[13px] text-muted-foreground">{tip}</p>}
        </div>

        {/* Monitor numbers */}
        {attempt.monitor && <MonitorStats s={s} testId={attempt.testId} />}

        {/* Pro: trend tease for free accounts */}
        {!isPro && (
          <button
            type="button"
            onClick={() => setShowPro(true)}
            className="mt-4 w-full flex items-center gap-3 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5 text-left active:opacity-80"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold-border">
              <Zap className="h-4 w-4 text-gold" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold">Is it getting tighter?</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Pro tracks every test: trend, carry spread and your miss pattern over time.</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          </button>
        )}

        <ShareButton attempt={attempt} />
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
      <ProModal
        open={showPro}
        onClose={() => setShowPro(false)}
        feature="test_history"
        reason="Pro saves every test and shows your trend, carry spread and miss pattern over time, so you know the work is paying off."
      />
    </AppShell>
  );
}

function LadderBreakdown({ attempt }: { attempt: TestAttempt }) {
  const rungs = ladderRungs(attempt);
  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-4">
      <p className="text-muted-foreground mb-3 type-label">Rung by rung</p>
      <div className="space-y-2">
        {rungs.map((y, i) => {
          const shots = attempt.shots.slice(i * ballsPerRung(attempt), (i + 1) * ballsPerRung(attempt));
          const h = shots.filter((s) => s.result === "in").length;
          return (
            <div key={y} className="flex items-center gap-3">
              <span className="w-14 font-stats text-[20px] leading-none tabular-nums">{y}<span className="text-[13px] text-muted-foreground"> yd</span></span>
              <div className="flex flex-1 gap-1.5">
                {shots.map((s, j) => (
                  <span key={j} className={cn("h-2.5 flex-1 rounded-full", s.result === "in" ? "bg-ok" : "bg-destructive/60")} />
                ))}
              </div>
              <span className="w-10 text-right text-[13px] font-bold tabular-nums">{h}/{shots.length}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MissCompass({ misses, hits, fairway }: { misses: TestSummary["misses"]; hits: number; fairway: boolean }) {
  const cell = (label: string, n: number, center = false) => (
    <div className={cn(
      "flex flex-col items-center justify-center rounded-[14px] py-2.5",
      center ? "bg-ok/15 text-ok" : n > 0 ? "bg-muted" : "bg-muted/40 text-muted-foreground",
    )}>
      <span className="font-stats text-[26px] leading-none tabular-nums">{n}</span>
      <span className="mt-0.5 type-label">{label}</span>
    </div>
  );
  if (fairway) {
    return (
      <div className="mt-3 grid grid-cols-3 gap-2">
        {cell("Left", misses.left)}
        {cell("Fairway", hits, true)}
        {cell("Right", misses.right)}
      </div>
    );
  }
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      <span />{cell("Long", misses.long)}<span />
      {cell("Left", misses.left)}{cell("In", hits, true)}{cell("Right", misses.right)}
      <span />{cell("Short", misses.short)}<span />
    </div>
  );
}

function MonitorStats({ s, testId }: { s: TestSummary; testId: TestId }) {
  const items: { label: string; value: string; sub?: string }[] = [];
  if (s.avgCarry !== undefined) items.push({ label: "Avg carry", value: `${s.avgCarry}`, sub: "yds" });
  if (s.carrySpread !== undefined) items.push({ label: "Carry spread", value: `±${s.carrySpread}`, sub: "yds (1 SD)" });
  if (s.carryBias !== undefined && testId !== "fairway") {
    items.push({ label: "Carry bias", value: `${Math.abs(s.carryBias)}`, sub: s.carryBias === 0 ? "yds, dead on" : s.carryBias < 0 ? "yds short" : "yds long" });
  }
  if (s.offlineSpread !== undefined) items.push({ label: "Offline spread", value: `±${s.offlineSpread}`, sub: "yds (1 SD)" });
  if (items.length === 0) return null;
  return (
    <div className="mt-4 grid grid-cols-2 gap-2.5">
      {items.map((it) => (
        <div key={it.label} className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-muted-foreground type-label">{it.label}</p>
          <p className="mt-1 font-stats text-[30px] leading-none tabular-nums text-primary">{it.value}</p>
          {it.sub && <p className="mt-0.5 text-[13px] font-semibold text-muted-foreground">{it.sub}</p>}
        </div>
      ))}
    </div>
  );
}

function ShareButton({ attempt }: { attempt: TestAttempt }) {
  const def = testDef(attempt.testId);
  const share = async () => {
    const what = attempt.testId === "fairway"
      ? `${attempt.hits}/${attempt.total} fairways (${attempt.window} yd wide) with my ${attempt.club}`
      : attempt.testId === "ladder"
        ? `${attempt.hits}/${attempt.total} on the wedge ladder, all within ${attempt.window} yds`
        : `${attempt.hits}/${attempt.total} within ${attempt.window} yds with my ${attempt.club}`;
    const text = `I hit ${what} on the Range Rat ${def.name}. Can you beat it?`;
    // Opens a score card with a button into the exact same test
    const url = testShareUrl(window.location.origin, attempt, loadProfileName());
    track("test_shared", { test: attempt.testId });
    try {
      if (navigator.share) { await navigator.share({ text, url }); return; }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Couldn't share. Try again.");
    }
  };
  return (
    <button
      type="button"
      onClick={share}
      className="mt-4 w-full flex items-center justify-center gap-2 rounded-[14px] border border-primary/40 bg-primary/5 py-3.5 text-primary active:opacity-80 type-button"
    >
      <Share className="h-4 w-4" /> Share my score
    </button>
  );
}

// ─── Progress (Pro) ───────────────────────────────────────────────────────────

export function ProgressSection({ attempts, combine, isPro }: { attempts: TestAttempt[]; combine: CombineAttempt[]; isPro: boolean }) {
  const [showPro, setShowPro] = useState(false);
  // One line per test and club: "Stock Club Test · 7 Iron"
  const groups = useMemo(() => {
    const map = new Map<string, TestAttempt[]>();
    for (const a of attempts) {
      const k = attemptKey(a);
      map.set(k, [...(map.get(k) ?? []), a]);
    }
    return [...map.entries()].sort((a, b) => b[1][b[1].length - 1].completedAt.localeCompare(a[1][a[1].length - 1].completedAt));
  }, [attempts]);
  const [key, setKey] = useState<string | null>(null);
  const active = groups.find(([k]) => k === key) ?? groups[0];

  if (!isPro) {
    return (
      <div className="relative overflow-hidden rounded-[22px] border border-border bg-card">
        <div className="blur-[6px] pointer-events-none select-none p-4" aria-hidden>
          <TrendChart points={[52, 58, 55, 63, 60, 67, 70, 73]} pass={70} />
          <div className="mt-3 grid grid-cols-3 gap-2">
            {["Tests", "Avg", "Best"].map((l) => (
              <div key={l} className="rounded-xl bg-muted p-2.5 text-center"><p className="font-stats text-[22px]">24</p><p className="text-[11px]">{l}</p></div>
            ))}
          </div>
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/40 px-6 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-border bg-gold-bg">
            <Lock className="h-5 w-5 text-gold" />
          </div>
          <p className="mt-2 text-[15px] font-bold">See your trend over time</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Every test and Combine saved, per club, with carry spread and miss pattern.</p>
          <button
            type="button"
            onClick={() => setShowPro(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-[12px] bg-primary px-4 py-2.5 text-primary-foreground type-chip"
          >
            <Zap className="h-3.5 w-3.5" /> Unlock with Pro
          </button>
        </div>
        <ProModal
          open={showPro}
          onClose={() => setShowPro(false)}
          feature="test_history"
          reason="Pro saves every test and shows your trend, carry spread and miss pattern over time, so you know the work is paying off."
        />
      </div>
    );
  }

  const combineTrend = combine.length > 0 ? <CombineTrend attempts={combine} /> : null;

  if (!active) {
    return (
      <div className="space-y-3">
        {combineTrend}
        <div className="rounded-[22px] border border-dashed border-border p-5 text-center">
          <p className="text-[15px] font-semibold">No consistency tests yet</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Finish a test and your trend shows up here.</p>
        </div>
      </div>
    );
  }

  const [, list] = active;
  const first = list[0];
  const def = testDef(first.testId);
  const pcts = list.map((a) => Math.round((a.hits / a.total) * 100));
  const recent = pcts.slice(-5);
  const avgRecent = Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
  // A short test's 10/10 shouldn't set the best: use full-length tests when there are any
  const full = list.filter(isFullLength);
  const best = Math.max(...(full.length ? full : list).map((a) => Math.round((a.hits / a.total) * 100)));
  const early = pcts.slice(0, Math.min(5, Math.floor(pcts.length / 2)));
  const change = early.length > 0 && pcts.length >= 4
    ? avgRecent - Math.round(early.reduce((a, b) => a + b, 0) / early.length)
    : null;
  const allShots = list.flatMap((a) => a.shots);
  const all = summarize(allShots, first.testId);
  const pattern = missPattern(all.misses);
  const spreads = list
    .filter((a) => a.monitor)
    .map((a) => summarize(a.shots, a.testId).carrySpread)
    .filter((n): n is number => n !== undefined);
  const windows = new Set(list.map((a) => a.window));

  return (
    <div className="space-y-3">
      {combineTrend}
      {groups.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {groups.map(([k, l]) => (
            <PillBtn key={k} active={k === active[0]} onClick={() => setKey(k)}>
              {l[0].testId === "ladder" ? "Distance Ladder" : `${testDef(l[0].testId).name.replace(" Test", "")} · ${l[0].club}`}
            </PillBtn>
          ))}
        </div>
      )}

      <div className="rounded-[22px] border border-border bg-card p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-[15px] font-bold">{first.testId === "ladder" ? def.name : `${def.name} · ${first.club}`}</p>
          <p className="text-[13px] font-semibold text-muted-foreground">% in</p>
        </div>
        <TrendChart points={pcts.slice(-12)} short={list.slice(-12).map((a) => !isFullLength(a))} pass={Math.round(def.passPct * 100)} />
        {list.some((a) => !isFullLength(a)) && <p className="mt-1 text-[13px] text-muted-foreground">Hollow dots are shorter tests, a rougher read.</p>}
        {windows.size > 1 && <p className="mt-1 text-[13px] text-muted-foreground">Includes tests at different windows ({[...windows].sort((a, b) => a - b).join(", ")} yds).</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <MiniStat label="Tests" value={String(list.length)} />
          <MiniStat label="Last 5 avg" value={`${avgRecent}%`} />
          <MiniStat label="Best" value={`${best}%`} />
        </div>
        {change !== null && change !== 0 && (
          <p className={cn("mt-3 text-[15px] font-semibold", change > 0 ? "text-ok" : "text-foreground")}>
            {change > 0 ? `Up ${change} points since your first tests.` : `Down ${Math.abs(change)} points since your first tests.`}
          </p>
        )}
      </div>

      {spreads.length >= 2 && (
        <div className="rounded-[22px] border border-border bg-card p-4">
          <div className="flex items-baseline justify-between">
            <p className="text-[15px] font-bold">Carry spread</p>
            <p className="text-[13px] font-semibold text-muted-foreground">yds, lower is better</p>
          </div>
          <TrendChart points={spreads.slice(-12)} invert />
          <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
            First ±{spreads[0]} yds, latest ±{spreads[spreads.length - 1]} yds.
          </p>
        </div>
      )}

      <div className="rounded-[22px] border border-border bg-card p-4">
        <p className="text-[15px] font-bold">Miss pattern, all tests</p>
        <MissCompass misses={all.misses} hits={all.hits} fairway={first.testId === "fairway"} />
        {pattern && <p className="mt-3 text-[15px] font-semibold">{pattern}</p>}
      </div>

      <div className="rounded-[22px] border border-border bg-card overflow-hidden">
        <p className="px-4 pt-3.5 pb-2 text-[15px] font-bold">History</p>
        {[...list].reverse().slice(0, 10).map((a) => (
          <div key={a.id} className="flex items-center gap-3 border-t border-border px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold">
                {new Date(a.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                <span className="ml-2 text-[13px] font-medium text-muted-foreground">{windowLabel(a.testId, a.window)}{!isFullLength(a) ? ` · ${a.total} balls` : ""}{a.monitor ? " · monitor" : ""}</span>
              </p>
            </div>
            <span className="font-stats text-[22px] leading-none tabular-nums">{a.hits}/{a.total}</span>
            {a.hits >= passMark(def, a.total) && <Check className="h-4 w-4 text-ok" />}
          </div>
        ))}
      </div>
    </div>
  );
}

function CombineTrend({ attempts }: { attempts: CombineAttempt[] }) {
  const scores = attempts.map((a) => a.overallScore);
  const best = Math.max(...scores);
  const last = scores[scores.length - 1];
  const prev = scores.length > 1 ? scores[scores.length - 2] : null;
  return (
    <div className="rounded-[22px] border border-border bg-card p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-[15px] font-bold">Combine score</p>
        <p className="text-[13px] font-semibold text-muted-foreground">out of 100</p>
      </div>
      <TrendChart points={scores.slice(-12)} />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniStat label="Combines" value={String(scores.length)} />
        <MiniStat label="Last" value={String(last)} />
        <MiniStat label="Best" value={String(best)} />
      </div>
      {prev !== null && last !== prev && (
        <p className={cn("mt-3 text-[15px] font-semibold", last > prev ? "text-ok" : "text-foreground")}>
          {last > prev ? `Up ${last - prev} on your last Combine.` : `Down ${prev - last} on your last Combine.`}
        </p>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 p-2.5 text-center">
      <p className="font-stats text-[24px] leading-none tabular-nums">{value}</p>
      <p className="mt-1 text-muted-foreground type-label">{label}</p>
    </div>
  );
}

// Small line chart, one point per test, oldest on the left
function TrendChart({ points, pass, invert = false, short }: { points: number[]; pass?: number; invert?: boolean; short?: boolean[] }) {
  const W = 320, H = 110, P = 10;
  if (points.length < 2) {
    return <p className="mt-3 text-[13px] text-muted-foreground">Take this test again to start your trend line.</p>;
  }
  const lo = invert ? 0 : Math.min(...points, pass ?? 100) - 5;
  const hi = invert ? Math.max(...points) * 1.2 : 100;
  const x = (i: number) => P + (i * (W - 2 * P)) / (points.length - 1);
  const y = (v: number) => H - P - ((v - Math.max(0, lo)) / (hi - Math.max(0, lo) || 1)) * (H - 2 * P);
  const d = points.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full h-[110px]" role="img" aria-label="Trend">
      {pass !== undefined && (
        <>
          <line x1={P} x2={W - P} y1={y(pass)} y2={y(pass)} stroke="currentColor" className="text-ok" strokeDasharray="4 4" strokeWidth={1} opacity={0.7} />
          <text x={W - P} y={y(pass) - 4} textAnchor="end" className="fill-ok text-[10px] font-bold">PASS</text>
        </>
      )}
      <path d={d} fill="none" stroke="currentColor" className="text-primary" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((v, i) => (
        short?.[i]
          ? <circle key={i} cx={x(i)} cy={y(v)} r={3} className="fill-background stroke-primary" strokeWidth={1.5} />
          : <circle key={i} cx={x(i)} cy={y(v)} r={i === points.length - 1 ? 4.5 : 3} className="fill-primary" />
      ))}
    </svg>
  );
}

// ─── Shared bits ──────────────────────────────────────────────────────────────

function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 z-40 bg-gradient-to-t from-background via-background/95 to-transparent"
         style={{ bottom: "calc(68px + env(safe-area-inset-bottom))" }}>
      <div className="mx-auto w-full max-w-[430px] px-4 pt-5 pb-4">{children}</div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <p className="text-muted-foreground mb-2 type-label">{label}</p>
      {children}
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-border bg-muted px-3 py-1 text-[13px] font-semibold text-muted-foreground">
      {children}
    </span>
  );
}

function PillBtn({ active, onClick, children, block }: { active: boolean; onClick: () => void; children: React.ReactNode; block?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-[15px] font-semibold transition-colors",
        block && "w-full",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-foreground active:opacity-80",
      )}
    >
      {children}
    </button>
  );
}

function Stepper({ value, unit, step, min, max, onChange, typeable, typeLabel }: {
  value: number; unit: string; step: number; min: number; max: number; onChange: (n: number) => void;
  typeable?: boolean; typeLabel?: string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  // Typeable steppers: tap the number to type any value, kept in range on
  // Enter or when the field loses focus.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft));
    if (draft.trim() !== "" && Number.isFinite(n)) onChange(clamp(n));
    setDraft(null);
  };
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label="Less" onClick={() => onChange(clamp(value - step))} className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-border bg-card active:bg-muted">
        <Minus className="h-5 w-5" />
      </button>
      <div className="flex-1 text-center">
        {typeable && draft !== null ? (
          <input
            autoFocus
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={typeLabel ?? unit}
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className="w-24 rounded-[12px] border border-primary/50 bg-card text-center font-stats text-[40px] leading-none tabular-nums text-primary outline-none"
          />
        ) : typeable ? (
          <button type="button" aria-label={typeLabel ?? `Type ${unit}`} onClick={() => setDraft(String(value))} className="rounded-[12px] px-2 active:bg-muted">
            <span className="font-stats text-[40px] leading-none tabular-nums text-primary underline decoration-primary/30 decoration-2 underline-offset-4">{value}</span>
          </button>
        ) : (
          <span className="font-stats text-[40px] leading-none tabular-nums text-primary">{value}</span>
        )}
        <span className="ml-1.5 text-muted-foreground type-label">{unit}</span>
      </div>
      <button type="button" aria-label="More" onClick={() => onChange(clamp(value + step))} className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-border bg-card active:bg-muted">
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
}
