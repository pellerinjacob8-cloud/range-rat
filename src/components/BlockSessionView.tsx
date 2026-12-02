import { useEffect, useState } from "react";
import { ArrowLeftRight, Check, ChevronLeft, Lightbulb, Sparkles, Target, Undo2, X } from "lucide-react";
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
import type { PracticeBlock } from "@/lib/practicePlan";
import { tallyOf, type BlockTaps } from "@/lib/blockScores";
import { CircleBadge } from "@/components/DispersionCircle";

const HINT_KEY = "range-rat:seen-block-hint";

interface BlockSessionViewProps {
  blocks: PracticeBlock[];
  index: number;
  onIndexChange: (i: number) => void;
  taps?: BlockTaps;                               // scored blocks: Hit / Miss taps so far
  onTapsChange?: (blockId: string, taps: string) => void;
  onFinish: (blocksDone: number) => void;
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

export function BlockSessionView({ blocks, index, onIndexChange, taps, onTapsChange, onFinish, onDiscard }: BlockSessionViewProps) {
  useWakeLock();
  const [tipOpen, setTipOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [showHint, setShowHint] = useState(() => {
    try { return !localStorage.getItem(HINT_KEY); } catch { return false; }
  });

  const safeIndex = Math.min(Math.max(index, 0), blocks.length - 1);
  const block = blocks[safeIndex];
  // Tight fairway blocks offer a one tap swap between the safe club and driver.
  const [swappedId, setSwappedId] = useState<string | null>(null);
  const swapped = !!block.altClub && swappedId === block.id;
  const shownClub = swapped ? block.altClub! : block.club;
  const total = blocks.length;
  const isLast = safeIndex === total - 1;
  const ballsHit = blocks
    .slice(0, safeIndex)
    .filter((b) => b.unit === "balls")
    .reduce((s, b) => s + b.balls, 0);
  const progressPct = (safeIndex / total) * 100;
  // Scored block: Hit / Miss counter. Taps stop once every ball is counted.
  const blockTaps = block ? taps?.[block.id] ?? "" : "";
  const tally = block ? tallyOf(block, blockTaps) : null;
  const tallyFull = !!tally && tally.hits + tally.misses >= tally.balls;
  const oneShot = !!tally && tally.balls === 1;
  const tap = (c: "h" | "m") => {
    if (!block || !tally || tallyFull) return;
    onTapsChange?.(block.id, blockTaps + c);
  };
  const undoTap = () => {
    if (block && blockTaps) onTapsChange?.(block.id, blockTaps.slice(0, -1));
  };

  const next = () => {
    if (showHint) {
      setShowHint(false);
      try { localStorage.setItem(HINT_KEY, "1"); } catch {}
    }
    setTipOpen(false);
    if (isLast) onFinish(total);
    else onIndexChange(safeIndex + 1);
  };

  const back = () => {
    setTipOpen(false);
    if (safeIndex > 0) onIndexChange(safeIndex - 1);
  };

  if (!block) return null;

  return (
    <AppShell showBack onBack={() => setEndOpen(true)} hideTabBar>
      <div className="flex min-h-[calc(100dvh-5.5rem-env(safe-area-inset-top))] flex-col">
        {/* Progress */}
        <div className="flex items-center justify-between text-[13px] font-bold tabular-nums text-muted-foreground">
          <span>{safeIndex + 1} of {total}</span>
          <span>{ballsHit} balls</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-500 ease-out" style={{ width: `${progressPct}%` }} />
        </div>

        {/* Block: club, balls, one line */}
        <div key={block.id} className="flex flex-1 flex-col items-center justify-center px-2 py-8 text-center animate-in fade-in duration-300">
          <div className="flex items-center gap-2">
            <p className="text-[12px] font-bold uppercase tracking-[0.2em] text-gold">{block.section}</p>
            {block.forYou && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold-border bg-gold-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
                <Sparkles className="h-3 w-3" /> For you
              </span>
            )}
          </div>

          <h1 className="mt-3 font-display text-[40px] leading-[1.02] tracking-[-0.01em] text-primary">{shownClub}</h1>
          {block.altClub && (
            <button
              type="button"
              onClick={() => setSwappedId(swapped ? null : block.id)}
              className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full border border-primary bg-primary/5 px-3 text-[12.5px] font-bold text-primary active:bg-primary/10"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Swap to {swapped ? block.club : block.altClub}
            </button>
          )}
          {block.aid && (
            <p className="mt-2 text-[13px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Aid: {block.aid}</p>
          )}

          {tally && oneShot ? (
            <>
              <p className="mt-5 text-[12px] font-bold uppercase tracking-[0.2em] text-muted-foreground">One shot</p>
              <p
                className={cn(
                  "mt-1 font-display text-[64px] leading-none",
                  tally.status === "passed" ? "text-primary" : tally.status === "missed" ? "text-destructive" : "text-foreground",
                )}
              >
                {tally.status === "passed" ? "Made it" : tally.status === "missed" ? "Missed" : "Make it count"}
              </p>
            </>
          ) : tally ? (
            <>
              <p className="mt-5 font-stats text-[88px] leading-none tabular-nums text-foreground">
                {tally.hits}<span className="text-[40px] text-muted-foreground"> of {tally.balls}</span>
              </p>
              <p
                className={cn(
                  "mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-bold uppercase tracking-[0.12em]",
                  tally.status === "passed" && "bg-primary text-primary-foreground",
                  tally.status === "missed" && "bg-destructive/10 text-destructive",
                  tally.status === "open" && "bg-muted text-muted-foreground",
                )}
              >
                {tally.status === "passed" ? <><Check className="h-3.5 w-3.5" /> Passed</> : tally.status === "missed" ? "Missed" : `Need ${tally.need}`}
              </p>
            </>
          ) : (
            <>
              <p className="mt-6 font-stats text-[104px] leading-none tabular-nums text-foreground">
                {block.balls > 0 ? block.balls : "–"}
              </p>
              <p className="mt-1 text-[14px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                {block.unit === "balls" ? (block.balls === 1 ? "ball" : "balls") : block.unit}
              </p>
            </>
          )}

          <p className={cn("max-w-[320px] text-[19px] font-semibold leading-snug text-foreground", tally ? "mt-5" : "mt-7")}>{block.cue}</p>
          {block.score?.radius ? (
            <div className="mt-3 inline-flex items-center gap-2.5 rounded-full border border-border bg-card py-1 pl-1 pr-4">
              <CircleBadge radius={block.score.radius} className="h-9 w-9" />
              <span className="text-[14px] font-bold">
                {block.yards ? `Target ${block.yards} yds · Hit = inside ${block.score.radius} yds` : `Hit = inside ${block.score.radius} yds`}
              </span>
            </div>
          ) : block.yards ? (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-1.5 text-[14px] font-bold tabular-nums">
              <Target className="h-4 w-4 text-primary" /> Target {block.yards} yds
            </p>
          ) : null}
          {block.score?.target && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-semibold text-gold">
              <Target className="h-4 w-4" /> {block.score.target}
            </p>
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
              {oneShot ? "Tap Make or Miss, then tap Next." : tally ? "Tap Hit or Miss after each ball, then tap Next." : "Hit your balls, then tap Next."}
            </p>
          )}
        </div>

        {/* Controls, in thumb reach */}
        <div className="space-y-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {tally && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => tap("h")}
                disabled={tallyFull}
                className="flex h-16 items-center justify-center gap-2 rounded-[16px] border-2 border-primary bg-primary/5 text-[17px] font-bold uppercase tracking-[0.06em] text-primary active:bg-primary/15 disabled:opacity-40"
              >
                <Check className="h-5 w-5" /> {oneShot ? "Make" : "Hit"}
              </button>
              <button
                type="button"
                onClick={() => tap("m")}
                disabled={tallyFull}
                className="flex h-16 items-center justify-center gap-2 rounded-[16px] border-2 border-border bg-card text-[17px] font-bold uppercase tracking-[0.06em] text-foreground active:bg-muted disabled:opacity-40"
              >
                <X className="h-5 w-5" /> Miss
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={next}
            className="h-16 w-full rounded-[16px] bg-primary text-[16px] font-bold uppercase tracking-[0.08em] text-primary-foreground transition-opacity active:opacity-90"
          >
            {isLast ? "Finish" : "Next"}
          </button>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={back}
              disabled={safeIndex === 0}
              className={cn(
                "inline-flex h-12 items-center gap-1 px-3 text-[14px] font-bold text-muted-foreground",
                safeIndex === 0 ? "opacity-30" : "active:text-foreground",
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
                  "inline-flex h-12 items-center gap-1 px-3 text-[14px] font-bold text-muted-foreground",
                  !blockTaps ? "opacity-30" : "active:text-foreground",
                )}
              >
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setEndOpen(true)}
              className="inline-flex h-12 items-center px-3 text-[14px] font-bold text-muted-foreground active:text-foreground"
            >
              End
            </button>
          </div>
        </div>
      </div>

      {/* Tip sheet */}
      <Sheet open={tipOpen} onOpenChange={setTipOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-[430px] rounded-t-[24px] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="text-left">
            <SheetTitle className="font-display text-[26px] font-normal leading-tight">{block.cue}</SheetTitle>
            <SheetDescription className="text-[15px] leading-relaxed text-foreground/80">{block.detail}</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>

      {/* End session */}
      <AlertDialog open={endOpen} onOpenChange={setEndOpen}>
        <AlertDialogContent className="max-w-[400px] rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>End session?</AlertDialogTitle>
            <AlertDialogDescription>
              {ballsHit > 0
                ? `You've hit ${ballsHit} balls. Save what you've done, or throw it out.`
                : "Nothing has been hit yet."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            {ballsHit > 0 && (
              <button
                type="button"
                onClick={() => { setEndOpen(false); onFinish(safeIndex); }}
                className="h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground active:opacity-90"
              >
                Save and finish
              </button>
            )}
            <button
              type="button"
              onClick={() => { setEndOpen(false); onDiscard(); }}
              className="h-11 rounded-xl border border-border px-4 text-sm font-bold text-muted-foreground active:bg-muted"
            >
              Discard
            </button>
            <AlertDialogCancel className="mt-0 h-11 rounded-xl">Keep going</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
