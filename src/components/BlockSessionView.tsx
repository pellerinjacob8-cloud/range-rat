import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, ChevronDown, ChevronLeft, Lightbulb, ListChecks, Minus, Plus, Shuffle, Sparkles, Target, Undo2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { FINAL_TEST_ID } from "@/lib/drills";
import { MIN_ACTIVITY_BALLS } from "@/lib/activity";
import { clubTitle, type PracticeBlock } from "@/lib/practicePlan";
import { hitSoFar, tallyOf, tapsForScore, type BlockTaps } from "@/lib/blockScores";
import { BallSlots } from "@/components/BallSlots";
import { loadRunMode, saveRunMode, type RunMode } from "@/lib/runMode";
import { mixShotAt, targetAt, targetsFor } from "@/lib/randomTargets";
import { useYardRounding } from "@/lib/yardRounding";
import { breakLabel, distUnit, hitRule, hitWord, ruleTag, shortGuide, shortTag } from "@/lib/shortGame";
import { alignShots, isFairwayBlock, isSimBlock, shotLine, simRadius, simReady, type BallShots, type BlockShots, type SimShot } from "@/lib/simShots";
import { FairwayStrip } from "@/components/DispersionCircle";
import { SimShotEntry } from "@/components/SimEntry";
import { SimSwitch } from "@/components/SimSwitch";
import { RESULT_LABELS, missLabel } from "@/lib/tests";

const HINT_KEY = "range-rat:seen-block-hint";

interface BlockSessionViewProps {
  blocks: PracticeBlock[];
  index: number;
  onIndexChange: (i: number) => void;
  taps?: BlockTaps;                               // scored blocks: Hit / Miss taps so far
  onTapsChange?: (blockId: string, taps: string) => void;
  // Sim mode: carry and offline per ball on scored full swing blocks. The
  // switch at the top flips it any time; balls already hit stay as recorded.
  // Without onSimChange (tests) the runner keeps Hit and Miss buttons.
  sim?: boolean;
  onSimChange?: (on: boolean) => void;
  shots?: BlockShots;
  onShotsChange?: (blockId: string, shots: BallShots) => void;
  checked?: string[];                             // Checklist mode: blocks checked off
  onCheckedChange?: (ids: string[]) => void;
  onPickWedge?: (index: number, club: string) => void; // "Wedge" blocks: which wedge from the bag
  // Final test on Standard sessions: last and best, null before the first one
  finalHistory?: { last: number; best: number } | null;
  startEnding?: boolean; // open on the End pop up (the X on Home's Resume card)
  // How many blocks were finished. Ending early and Checklist also pass which
  // ones, plus the balls already hit in unfinished blocks (by block id).
  onFinish: (blocksDone: number, doneIds?: string[], partial?: Record<string, number>) => void;
  onDiscard: () => void;
}

// Keeps the phone screen on while the golfer is hitting balls. Silently does
// nothing where the Wake Lock API isn't available.
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const request = () => {
      nav.wakeLock!.request("screen").then((s) => {
        if (cancelled) s.release().catch(() => {});
        else sentinel = s;
      }).catch(() => {});
    };
    const onVisible = () => { if (document.visibilityState === "visible") request(); };
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release().catch(() => {});
    };
  }, []);
}

// Guided or Checklist, switchable any time from the top of the runner.
function ModeToggle({ mode, onChange }: { mode: RunMode; onChange: (m: RunMode) => void }) {
  return (
    <div className="flex w-fit rounded-full bg-muted p-1" role="tablist" aria-label="Session mode">
      {(["guided", "checklist"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={mode === m}
          onClick={() => onChange(m)}
          className={cn(
            "h-8 rounded-full px-4 type-chip transition-colors",
            mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
          )}
        >
          {m === "guided" ? "Guided" : "Checklist"}
        </button>
      ))}
    </div>
  );
}

function finalLine(h: { last: number; best: number } | null | undefined, balls: number): string {
  return h ? `Last ${h.last} of ${balls} · Best ${h.best} of ${balls}` : "No score yet. This is the one to beat.";
}

export function BlockSessionView({ blocks, index, onIndexChange, taps, onTapsChange, sim: simMode = false, onSimChange, shots, onShotsChange, checked, onCheckedChange, onPickWedge, finalHistory, startEnding = false, onFinish, onDiscard }: BlockSessionViewProps) {
  useWakeLock();
  const [mode, setMode] = useState<RunMode>(loadRunMode);
  const [tipOpen, setTipOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(startEnding);
  const [showHint, setShowHint] = useState(() => {
    try { return !localStorage.getItem(HINT_KEY); } catch { return false; }
  });

  const safeIndex = Math.min(Math.max(index, 0), blocks.length - 1);
  const block = blocks[safeIndex];
  // Tight fairway blocks offer a one tap swap between the safe club and driver.
  const [swappedId, setSwappedId] = useState<string | null>(null);
  const swapped = !!block.altClub && swappedId === block.id;
  const wedgePick = !!block.wedges?.length && !!onPickWedge;
  const shownClub = swapped ? block.altClub! : wedgePick ? "Wedge" : block.club;
  const total = blocks.length;
  const isLast = safeIndex === total - 1;
  // Blocks moved past stay done after a Back, so ending there keeps their balls.
  const checkedIds = checked ?? [];
  const doneSet = new Set([...checkedIds, ...blocks.slice(0, safeIndex).map((b) => b.id)]);
  // Blocks with no taps to read ask for the balls hit in the End pop up.
  const asksBalls = !!block && !block.score && !block.random && block.unit === "balls" && block.balls > 0;
  const [typedBalls, setTypedBalls] = useState<{ id: string; balls: number } | null>(null);
  const typedHere = block && typedBalls?.id === block.id ? typedBalls.balls : undefined;
  const soFar = hitSoFar(blocks, doneSet, taps, block ? { id: block.id, balls: typedHere } : undefined);
  const ballsHit = soFar.balls;
  const ballsHere = asksBalls ? typedHere ?? (doneSet.has(block.id) ? block.balls : 0) : 0;
  const progressPct = (safeIndex / total) * 100;
  // Scored block: Hit / Miss counter. Taps stop once every ball is counted.
  const blockTaps = block ? taps?.[block.id] ?? "" : "";
  const tally = block ? tallyOf(block, blockTaps) : null;
  const tallyFull = !!tally && tally.done;
  const finalTest = block?.id === FINAL_TEST_ID;
  const oneShot = !!tally && tally.balls === 1 && !block.random && !block.score?.streak;
  const short = block?.short;
  const rule = block ? hitRule(block.score, short) : null;
  const guide = short ? shortGuide(short, block.score) : null;
  const [, roundYds] = useYardRounding();
  // Random block: a new target every ball. Scored blocks move on with each
  // Hit or Miss; unscored ones keep an "s" per shot on the same taps string.
  const random = block?.random;
  const shotsTaken = random ? (tally ? blockTaps.length : [...blockTaps].filter((c) => c === "s").length) : 0;
  const shotIndex = random ? Math.min(shotsTaken, Math.max(0, block.balls - 1)) : 0;
  const shownYards = random ? roundYds(targetAt(random, shotIndex)) : block?.yards ? roundYds(block.yards) : undefined;
  const moreShots = !!random && !tally && shotIndex < block.balls - 1;
  // Club and yardage: the club for this ball comes with the number.
  const mixClub = random ? mixShotAt(random, shotIndex)?.club : undefined;
  // Sim mode: type carry and offline; hit or miss comes from the target and
  // the block's circle. Needs a target number, else Hit and Miss stay.
  // Fairway blocks score on offline, so they need no number.
  const fairwayBlock = isFairwayBlock(block);
  const sim = simMode && simReady(block);
  // One entry per ball so far: the logged shot, or null for a Range ball.
  const ballShots = block ? alignShots(shots?.[block.id], blockTaps.length) : [];
  const lastSim = ballShots[ballShots.length - 1] ?? null;
  const shownRule = rule ?? (sim ? `Hit = inside ${simRadius(block)} yds` : null);
  // The last ball of a block (or a one shot) moves on by itself after a
  // short beat, so the box can be seen filling. Not on the final block.
  const advanceTimer = useRef<number | null>(null);
  const cancelAdvance = () => {
    if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
  };
  useEffect(() => cancelAdvance, [safeIndex]);
  useEffect(() => setDetailsOpen(false), [safeIndex]);
  const tap = (c: "h" | "m") => {
    if (!block || !tally || tallyFull) return;
    const nextTaps = blockTaps + c;
    onTapsChange?.(block.id, nextTaps);
    if (tallyOf(block, nextTaps)?.done && !isLast) {
      cancelAdvance();
      advanceTimer.current = window.setTimeout(() => { advanceTimer.current = null; next(); }, 650);
    }
  };
  const logSim = (shot: SimShot) => {
    if (!block || !tally || tallyFull) return;
    onShotsChange?.(block.id, [...ballShots, shot]);
    tap(shot.result === "in" ? "h" : "m");
  };
  const undoTap = () => {
    cancelAdvance();
    if (block && blockTaps) {
      onTapsChange?.(block.id, blockTaps.slice(0, -1));
      if (ballShots.some(Boolean)) onShotsChange?.(block.id, ballShots.slice(0, -1));
    }
  };

  const switchMode = (m: RunMode) => {
    if (m === mode) return;
    cancelAdvance();
    saveRunMode(m);
    setMode(m);
    if (m === "checklist") {
      // Blocks already walked through in Guided count as checked.
      onCheckedChange?.(blocks.filter((b) => doneSet.has(b.id) || tallyOf(b, taps?.[b.id])?.done).map((b) => b.id));
    } else {
      const first = blocks.findIndex((b) => !checkedIds.includes(b.id));
      onIndexChange(first === -1 ? total - 1 : first);
    }
  };

  // Ends with what was hit so far. Skipping the final test ends here too.
  const finishSoFar = () => {
    cancelAdvance();
    onFinish(soFar.doneIds.length, soFar.doneIds, soFar.partial);
  };

  const nextShot = () => {
    if (!block || !random) return;
    onTapsChange?.(block.id, "s".repeat(shotIndex + 1));
  };

  const next = () => {
    if (showHint) {
      setShowHint(false);
      try { localStorage.setItem(HINT_KEY, "1"); } catch {}
    }
    setTipOpen(false);
    if (finalTest && isLast && tally && !tally.done) finishSoFar();
    else if (isLast) onFinish(total);
    else {
      onCheckedChange?.(blocks.filter((b) => doneSet.has(b.id) || b.id === block.id).map((b) => b.id));
      onIndexChange(safeIndex + 1);
    }
  };

  const back = () => {
    setTipOpen(false);
    if (random && !tally && shotIndex > 0) {
      onTapsChange?.(block.id, "s".repeat(shotIndex - 1));
      return;
    }
    if (safeIndex > 0) onIndexChange(safeIndex - 1);
  };

  if (!block) return null;

  const toggles = (
    <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
      <ModeToggle mode={mode} onChange={switchMode} />
      {onSimChange && blocks.some(simReady) && <SimSwitch sim={simMode} onChange={onSimChange} />}
    </div>
  );

  if (mode === "checklist") {
    return (
      <ChecklistView
        blocks={blocks}
        taps={taps}
        onTapsChange={onTapsChange}
        onShotsChange={onShotsChange}
        checked={checkedIds}
        onCheckedChange={(ids) => onCheckedChange?.(ids)}
        onFinish={onFinish}
        onDiscard={onDiscard}
        finalHistory={finalHistory}
        startEnding={startEnding}
        toggle={toggles}
        simMode={simMode && blocks.some(simReady)}
      />
    );
  }

  return (
    <AppShell showBack onBack={() => setEndOpen(true)} hideTabBar>
      <div className="flex min-h-[calc(100dvh-5.5rem-env(safe-area-inset-top))] flex-col">
        {toggles}
        {/* Progress */}
        <div className="flex items-center justify-between text-[13px] font-bold tabular-nums text-muted-foreground">
          <span>{safeIndex + 1} of {total}</span>
          <span>{ballsHit} {ballsHit === 1 ? "ball" : "balls"}</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-500 ease-out" style={{ width: `${progressPct}%` }} />
        </div>

        {/* Block: club, balls, one line */}
        <div key={block.id} className="flex flex-1 flex-col items-center justify-center px-2 py-8 text-center animate-in fade-in duration-300">
          <div className="flex items-center gap-2">
            <p className="text-gold type-label">{block.section}</p>
            {block.forYou && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-border bg-gold-bg px-2 py-0.5 text-gold type-tag">
                <Sparkles className="h-3 w-3" /> For you
              </span>
            )}
          </div>

          {/* Target yardage first and biggest, so it reads at a glance in the sun.
              Blocks with no target (Any club, putter) show the club big instead. */}
          {short ? (
            <>
              <h1 className="mt-2 font-stats text-[96px] leading-none tabular-nums text-foreground">
                {short.dist}<span className="ml-1.5 text-[40px] text-muted-foreground">{distUnit(short.kind)}</span>
              </h1>
              <p className="mt-1 type-card text-primary">
                {short.kind === "putt" ? breakLabel(short.brk) : shownClub}
              </p>
            </>
          ) : random && shownYards !== undefined ? (
            <>
              <p className="mt-2 inline-flex items-center gap-1.5 text-muted-foreground tabular-nums type-label">
                <Shuffle className="h-3.5 w-3.5" /> Shot {shotIndex + 1} of {block.balls}
              </p>
              <h1 key={shotIndex} className="mt-1 font-stats text-[104px] leading-none tabular-nums text-foreground animate-in fade-in zoom-in-95 duration-300">
                {shownYards}<span className="ml-1.5 text-[40px] text-muted-foreground">yds</span>
              </h1>
              <p className="mt-1 type-card text-primary">
                {mixClub ?? (random.mode === "club" ? shownClub : "Pick your club")}
              </p>
              <p className="mt-1 text-[13px] font-semibold tabular-nums text-muted-foreground">
                Random {roundYds(random.min)} to {roundYds(random.max)} yds
              </p>
            </>
          ) : shownYards ? (
            <>
              <h1 className="mt-2 font-stats text-[96px] leading-none tabular-nums text-foreground">
                {shownYards}<span className="ml-1.5 text-[40px] text-muted-foreground">yds</span>
              </h1>
              <p className="mt-1 type-card text-primary">{shownClub}</p>
            </>
          ) : (
            <h1 className="mt-3 type-title text-primary">{shownClub}</h1>
          )}
          {block.altClub && (
            <button
              type="button"
              onClick={() => setSwappedId(swapped ? null : block.id)}
              className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-primary bg-primary/5 px-3 text-[13px] font-bold text-primary active:bg-primary/10"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Swap to {swapped ? block.club : block.altClub}
            </button>
          )}
          {wedgePick && (
            <div className="mt-2.5 flex flex-wrap justify-center gap-1.5" role="radiogroup" aria-label="Which wedge">
              {block.wedges!.map((w) => {
                const on = w.club === block.club;
                return (
                  <button
                    key={w.club}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={w.club}
                    onClick={() => { if (!on) onPickWedge!(safeIndex, w.club); }}
                    className={cn(
                      "h-9 min-w-[52px] rounded-full border px-3 type-chip transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground active:bg-muted",
                    )}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          )}
          {block.aid && (
            <p className="mt-2 text-muted-foreground type-label">Aid: {block.aid}</p>
          )}

          {shownRule ? (
            <p className="mt-3 text-[20px] font-semibold text-foreground">{shownRule}</p>
          ) : null}
          {/* Range mode fairway blocks show the fairway as a reminder. */}
          {fairwayBlock && !sim && block.score?.fairway && (
            <div className="mt-3 w-full"><FairwayStrip width={block.score.fairway} /></div>
          )}

          {tally && oneShot ? (
            <>
              <p className="mt-4 text-muted-foreground type-label">One shot</p>
              <div className="mt-3"><BallSlots taps={blockTaps} balls={1} need={1} /></div>
              <p
                className={cn(
                  "mt-3 type-title",
                  tally.status === "passed" ? "text-primary" : tally.status === "missed" ? "text-destructive" : "text-foreground",
                )}
              >
                {tally.status === "passed" ? "Made it" : tally.status === "missed" ? "Missed" : "Make it count"}
              </p>
            </>
          ) : tally ? (
            <>
              <p className="mt-4 font-stats text-[56px] leading-none tabular-nums text-foreground">
                {tally.hits}<span className="text-[28px] text-muted-foreground"> {block.score?.streak ? "in a row" : `of ${tally.balls}${short?.kind === "putt" ? ` ${ruleTag(block.score, short)}` : ""}`}</span>
              </p>
              <div className="mt-3 w-full">
                <BallSlots taps={block.score?.streak ? "h".repeat(tally.hits) : blockTaps} balls={tally.balls} need={tally.need} />
              </div>
              {block.score?.streak && (tally.putts ?? 0) > 0 && (
                <p className="mt-2 text-[13px] font-semibold tabular-nums text-muted-foreground">
                  {tally.putts} putts · best run {tally.best}
                </p>
              )}
              <p
                className={cn(
                  "mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1 type-chip",
                  tally.status === "passed" && "bg-primary text-primary-foreground",
                  tally.status === "missed" && "bg-destructive/10 text-destructive",
                  tally.status === "open" && "bg-muted text-muted-foreground",
                )}
              >
                {tally.status === "passed" ? <><Check className="h-3.5 w-3.5" /> Passed</> : tally.status === "missed" ? "Missed" : block.score?.streak ? `${tally.need - tally.hits} to go` : `Need ${tally.need}`}
              </p>
              {finalTest && (
                <>
                  <p className="mt-2 text-[13px] font-semibold tabular-nums text-muted-foreground">{finalLine(finalHistory, tally.balls)}</p>
                  {!blockTaps && isLast && (
                    <button
                      type="button"
                      onClick={finishSoFar}
                      className="mt-1 inline-flex h-11 items-center px-4 text-[15px] font-bold text-primary active:opacity-70"
                    >
                      Skip
                    </button>
                  )}
                </>
              )}
              {lastSim && (
                <p className="mt-2 text-[13px] font-semibold tabular-nums text-muted-foreground">
                  Last ball: {shotLine(lastSim)} · {fairwayBlock && lastSim.result === "in" ? "Fairway" : lastSim.miss?.length ? missLabel(lastSim.miss) : RESULT_LABELS[lastSim.result]}
                </p>
              )}
            </>
          ) : random ? null : (
            <>
              <p className={cn("font-stats leading-none tabular-nums text-foreground", block.yards ? "mt-5 text-[64px]" : "mt-6 text-[104px]")}>
                {block.balls > 0 ? block.balls : "–"}
              </p>
              <p className="mt-1 text-muted-foreground type-label">
                {block.unit === "balls" ? (block.balls === 1 ? "ball" : "balls") : block.unit}
              </p>
            </>
          )}

          <p className={cn("max-w-[320px] text-[17px] font-semibold leading-snug text-foreground", tally ? "mt-5" : "mt-7")}>{block.cue}</p>
          {block.score?.target && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-semibold text-gold">
              <Target className="h-4 w-4" /> {block.score.target}
            </p>
          )}

          {/* Why and Good sit in a closed Details dropdown, so the screen
              leads with the distance, the break and the ball boxes. */}
          {guide && (
            <div className="mt-3 w-full max-w-[340px]">
              <button
                type="button"
                onClick={() => setDetailsOpen((o) => !o)}
                aria-expanded={detailsOpen}
                className="mx-auto flex h-9 items-center gap-1 px-3 text-[13px] font-bold text-primary"
              >
                Details <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", detailsOpen && "rotate-180")} />
              </button>
              {detailsOpen && (
                <div className="mt-1 rounded-[14px] border border-border bg-card px-4 py-3 text-left">
                  <p className="text-[13px] leading-snug text-muted-foreground"><span className="font-bold text-foreground">Why: </span>{guide.why}</p>
                  <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground"><span className="font-bold text-foreground">Good: </span>{guide.good}</p>
                </div>
              )}
            </div>
          )}

          {block.detail && (
            <button
              type="button"
              onClick={() => setTipOpen(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[13px] font-bold text-primary active:bg-muted"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Tip
            </button>
          )}

          {showHint && safeIndex === 0 && (
            <p className="mt-5 text-[13px] text-muted-foreground">
              {sim ? "Type carry and offline from your sim after each ball, then tap Log ball." : oneShot ? "Tap Make or Miss, then tap Next." : tally ? "Tap Hit or Miss after each ball, then tap Next." : random ? "Hit to the number, then tap Next shot." : "Hit your balls, then tap Next."}
            </p>
          )}
        </div>

        {/* Controls, in thumb reach */}
        <div className="space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {tally && simMode && !sim && isSimBlock(block) && (
            <p className="text-center text-[13px] text-muted-foreground">No target yardage here, so this block uses Hit and Miss.</p>
          )}
          {tally && sim && (
            <SimShotEntry
              key={block.id}
              target={shownYards}
              radius={simRadius(block)}
              fairway={fairwayBlock && block.score?.fairway ? { width: block.score.fairway, ...(block.score.carry ? { carry: block.score.carry } : {}) } : undefined}
              disabled={tallyFull}
              onLog={logSim}
            />
          )}
          {tally && !sim && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => tap("h")}
                disabled={tallyFull}
                className="flex h-16 items-center justify-center gap-2 rounded-[14px] border-2 border-primary bg-primary/5 text-primary active:bg-primary/15 disabled:opacity-40 type-button"
              >
                <Check className="h-5 w-5" /> {oneShot && !short ? "Make" : hitWord(block.score, short)}
              </button>
              <button
                type="button"
                onClick={() => tap("m")}
                disabled={tallyFull}
                className="flex h-16 items-center justify-center gap-2 rounded-[14px] border-2 border-border bg-card text-foreground active:bg-muted disabled:opacity-40 type-button"
              >
                <X className="h-5 w-5" /> Miss
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={moreShots ? nextShot : next}
            className="h-16 w-full rounded-[14px] bg-primary text-primary-foreground transition-opacity active:opacity-90 type-button"
          >
            {moreShots ? "Next shot" : isLast ? "Finish" : "Next"}
          </button>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={back}
              disabled={safeIndex === 0 && !(random && !tally && shotIndex > 0)}
              className={cn(
                "inline-flex h-12 items-center gap-1 px-3 text-[15px] font-bold text-muted-foreground",
                safeIndex === 0 && !(random && !tally && shotIndex > 0) ? "opacity-30" : "active:text-foreground",
              )}
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            {tally && (
              <button
                type="button"
                onClick={undoTap}
                disabled={!blockTaps}
                className={cn(
                  "inline-flex h-12 items-center gap-1 px-3 text-[15px] font-bold text-muted-foreground",
                  !blockTaps ? "opacity-30" : "active:text-foreground",
                )}
              >
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setEndOpen(true)}
              className="inline-flex h-12 items-center px-3 text-[15px] font-bold text-muted-foreground active:text-foreground"
            >
              End
            </button>
          </div>
        </div>
      </div>

      {/* Tip sheet */}
      <Sheet open={tipOpen} onOpenChange={setTipOpen}>
        <SheetContent side="bottom" overlayClassName="bg-black/40 backdrop-blur-[6px]" className="mx-auto max-w-[430px] rounded-t-[28px] border-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="text-left">
            <SheetTitle className="type-sentence">{block.cue}</SheetTitle>
            <SheetDescription className="text-[15px] leading-relaxed text-foreground/80">{block.detail}</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>

      {/* End session */}
      <AlertDialog open={endOpen} onOpenChange={setEndOpen}>
        <AlertDialogContent className="max-w-[400px] rounded-[28px]">
          <AlertDialogHeader>
            <AlertDialogTitle>End session?</AlertDialogTitle>
            <AlertDialogDescription>
              {ballsHit > 0
                ? `You've hit ${ballsHit} ball${ballsHit === 1 ? "" : "s"}. Save what you've done, or throw it out.`
                : asksBalls ? "Add the balls you hit in this block to save them." : "Nothing has been hit yet."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {asksBalls && (
            <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-card px-4 py-2.5">
              <span className="text-[15px] font-semibold text-foreground">Balls hit in this block</span>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="One ball fewer"
                  disabled={ballsHere <= 0}
                  onClick={() => setTypedBalls({ id: block.id, balls: ballsHere - 1 })}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-primary active:bg-muted disabled:opacity-30"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center font-stats text-[24px] leading-none tabular-nums" aria-live="polite">{ballsHere}</span>
                <button
                  type="button"
                  aria-label="One ball more"
                  disabled={ballsHere >= block.balls}
                  onClick={() => setTypedBalls({ id: block.id, balls: ballsHere + 1 })}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-primary active:bg-muted disabled:opacity-30"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </span>
            </div>
          )}
          {ballsHit < MIN_ACTIVITY_BALLS && (
            <p className="text-[13px] text-muted-foreground">
              A session needs {MIN_ACTIVITY_BALLS} balls to count on your calendar and streak.{asksBalls ? " Add the ones you hit above." : ""}
            </p>
          )}
          <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:grid sm:space-x-0">
            {ballsHit > 0 && (
              <button
                type="button"
                onClick={() => { setEndOpen(false); finishSoFar(); }}
                className="type-button col-span-2 h-11 w-full whitespace-nowrap rounded-[14px] bg-primary px-4 text-primary-foreground active:opacity-90"
              >
                Save and finish
              </button>
            )}
            <button
              type="button"
              onClick={() => { setEndOpen(false); onDiscard(); }}
              className="type-button h-11 w-full whitespace-nowrap rounded-[14px] border border-border px-4 text-muted-foreground active:bg-muted"
            >
              Discard
            </button>
            <AlertDialogCancel className="mt-0 h-11 w-full whitespace-nowrap rounded-[14px] sm:mt-0">Keep going</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

// ─── Checklist mode ───────────────────────────────────────────────────────────

// The whole session on one screen. Tap a block to check it off, in any order.
// Scored blocks take a typed score ("7 of 10"), saved the same way as taps.
function ChecklistView({
  blocks,
  taps,
  onTapsChange,
  onShotsChange,
  checked,
  onCheckedChange,
  onFinish,
  onDiscard,
  finalHistory,
  startEnding,
  toggle,
  simMode,
}: {
  blocks: PracticeBlock[];
  taps?: BlockTaps;
  onTapsChange?: (blockId: string, taps: string) => void;
  onShotsChange?: (blockId: string, shots: BallShots) => void;
  checked: string[];
  onCheckedChange: (ids: string[]) => void;
  onFinish: (blocksDone: number, doneIds?: string[], partial?: Record<string, number>) => void;
  onDiscard: () => void;
  finalHistory?: { last: number; best: number } | null;
  startEnding: boolean;
  toggle: React.ReactNode;
  simMode: boolean;
}) {
  const [endOpen, setEndOpen] = useState(startEnding);
  const [tipBlock, setTipBlock] = useState<PracticeBlock | null>(null);
  const [, roundYds] = useYardRounding();
  const done = new Set(checked);
  const doneCount = blocks.filter((b) => done.has(b.id)).length;
  // Balls tapped in Guided on a block that isn't checked off still count.
  const soFar = hitSoFar(blocks, done, taps);
  const ballsHit = soFar.balls;
  const canSave = doneCount > 0 || ballsHit > 0;
  const ordered = (ids: Set<string>) => blocks.filter((b) => ids.has(b.id)).map((b) => b.id);

  const setChecked = (id: string, on: boolean) => {
    const next = new Set(done);
    if (on) next.add(id); else next.delete(id);
    onCheckedChange(ordered(next));
  };

  const setScore = (b: PracticeBlock, raw: string) => {
    const balls = Math.max(1, b.balls);
    // A typed score replaces any logged Sim balls for this block.
    if (isSimBlock(b)) onShotsChange?.(b.id, []);
    if (raw.trim() === "") {
      onTapsChange?.(b.id, "");
      return;
    }
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n)) return;
    onTapsChange?.(b.id, tapsForScore(n, balls));
    if (!done.has(b.id)) setChecked(b.id, true);
  };

  const finish = () => {
    onFinish(soFar.doneIds.length, soFar.doneIds, soFar.partial);
  };

  return (
    <AppShell showBack onBack={() => setEndOpen(true)} hideTabBar>
      <div className="flex min-h-[calc(100dvh-5.5rem-env(safe-area-inset-top))] flex-col">
        {toggle}
        <div className="flex items-center justify-between text-[13px] font-bold tabular-nums text-muted-foreground">
          <span>{doneCount} of {blocks.length} done</span>
          <span>{ballsHit} balls</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-500 ease-out" style={{ width: `${(doneCount / blocks.length) * 100}%` }} />
        </div>

        <ol className="mt-4 flex-1 space-y-2 pb-4">
          {blocks.map((b, i) => {
            const isDone = done.has(b.id);
            const t = b.score ? taps?.[b.id] ?? "" : "";
            const tally = tallyOf(b, t);
            const typed = tally && t.length > 0 ? String(tally.hits) : "";
            return (
              <li
                key={b.id}
                className={cn(
                  "flex items-center gap-3 rounded-[22px] border px-3 py-3 transition-colors",
                  isDone ? "border-primary/30 bg-primary/5" : "border-border bg-card",
                )}
              >
                <button
                  type="button"
                  onClick={() => setChecked(b.id, !isDone)}
                  aria-pressed={isDone}
                  aria-label={isDone ? `Uncheck block ${i + 1}` : `Check off block ${i + 1}`}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                      isDone ? "border-primary bg-primary text-primary-foreground" : "border-border",
                    )}
                  >
                    {isDone ? <Check className="h-4 w-4" strokeWidth={3} /> : <span className="font-stats text-[15px] text-muted-foreground">{i + 1}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={cn("truncate type-item", isDone && "text-muted-foreground line-through decoration-2")}>
                        {b.short ? shortTag(b.short) : b.random ? (b.random.mode === "mix" ? "Club and yardage" : b.random.mode === "club" ? `${b.club}, random` : "Random") : b.altClub ? `${b.club} or ${b.altClub}` : clubTitle(b)}
                      </span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted-foreground">
                        {b.balls} {b.unit === "balls" ? (b.balls === 1 ? "ball" : "balls") : b.unit}
                        {!b.random && !b.short && b.yards ? ` · ${roundYds(b.yards)} yds` : ""}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                      {b.cue}
                      {ruleTag(b.score, b.short) ? ` · ${ruleTag(b.score, b.short)}` : ""}
                    </span>
                    {b.id === FINAL_TEST_ID && (
                      <span className="mt-0.5 block text-[13px] font-semibold tabular-nums text-muted-foreground">{finalLine(finalHistory, b.balls)}</span>
                    )}
                    {b.random && (
                      <span className="mt-1 block text-[13px] font-bold leading-snug tabular-nums text-foreground">
                        {b.random.mode === "mix"
                          ? Array.from({ length: b.balls }, (_, k) => mixShotAt(b.random!, k)).map((m) => m ? `${m.club} ${roundYds(m.yards)}` : "").join(" · ")
                          : targetsFor(b.random, b.balls).map(roundYds).join(" · ")}
                      </span>
                    )}
                  </span>
                </button>
                {b.detail && (
                  <button type="button" aria-label="Tip" onClick={() => setTipBlock(b)} className="shrink-0 p-1.5 text-primary">
                    <Lightbulb className="h-4 w-4" />
                  </button>
                )}
                {tally && (
                  <label className="flex shrink-0 items-center gap-1 text-[13px] font-bold tabular-nums text-muted-foreground">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={tally.balls}
                      value={typed}
                      onChange={(e) => setScore(b, e.target.value)}
                      aria-label={`Hits on block ${i + 1}`}
                      placeholder="-"
                      className={cn(
                        "h-10 w-12 rounded-[10px] border bg-background text-center text-[15px] font-bold text-foreground outline-none focus:border-primary",
                        tally.status === "passed" ? "border-ok" : tally.status === "missed" ? "border-destructive/50" : "border-border",
                      )}
                    />
                    of {tally.balls}
                  </label>
                )}
              </li>
            );
          })}
        </ol>

        <div className="space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {blocks.some((b) => b.score) && (
            <p className="text-center text-[13px] text-muted-foreground">
              <ListChecks className="mr-1 inline h-3.5 w-3.5" />
              {simMode ? "Type your hits on scored blocks. Switch to Guided to log carry and offline." : "Type your hits on scored blocks. Switch to Guided to tap every ball."}
            </p>
          )}
          <button
            type="button"
            onClick={finish}
            disabled={!canSave}
            className="h-16 w-full rounded-[14px] bg-primary text-primary-foreground transition-opacity active:opacity-90 disabled:opacity-40 type-button"
          >
            Finish
          </button>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setEndOpen(true)}
              className="inline-flex h-12 items-center px-3 text-[15px] font-bold text-muted-foreground active:text-foreground"
            >
              End
            </button>
          </div>
        </div>
      </div>

      <Sheet open={!!tipBlock} onOpenChange={(o) => { if (!o) setTipBlock(null); }}>
        <SheetContent side="bottom" overlayClassName="bg-black/40 backdrop-blur-[6px]" className="mx-auto max-w-[430px] rounded-t-[28px] border-0 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="text-left">
            <SheetTitle className="type-sentence">{tipBlock?.cue}</SheetTitle>
            <SheetDescription className="text-[15px] leading-relaxed text-foreground/80">{tipBlock?.detail}</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>

      <AlertDialog open={endOpen} onOpenChange={setEndOpen}>
        <AlertDialogContent className="max-w-[400px] rounded-[28px]">
          <AlertDialogHeader>
            <AlertDialogTitle>End session?</AlertDialogTitle>
            <AlertDialogDescription>
              {doneCount > 0
                ? `You've checked off ${doneCount} block${doneCount === 1 ? "" : "s"}. Save what you've done, or throw it out.`
                : ballsHit > 0
                  ? `You've hit ${ballsHit} ball${ballsHit === 1 ? "" : "s"}. Save what you've done, or throw it out.`
                  : "Nothing has been checked off yet."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:grid sm:space-x-0">
            {canSave && (
              <button
                type="button"
                onClick={() => { setEndOpen(false); finish(); }}
                className="type-button col-span-2 h-11 w-full whitespace-nowrap rounded-[14px] bg-primary px-4 text-primary-foreground active:opacity-90"
              >
                Save and finish
              </button>
            )}
            <button
              type="button"
              onClick={() => { setEndOpen(false); onDiscard(); }}
              className="type-button h-11 w-full whitespace-nowrap rounded-[14px] border border-border px-4 text-muted-foreground active:bg-muted"
            >
              Discard
            </button>
            <AlertDialogCancel className="mt-0 h-11 w-full whitespace-nowrap rounded-[14px] sm:mt-0">Keep going</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
