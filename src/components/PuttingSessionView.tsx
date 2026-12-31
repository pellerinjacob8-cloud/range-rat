import { useEffect, useState } from "react";
import { Check, ChevronDown, Flag, MapPin, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { NextButton } from "@/components/NextButton";
import { KEEP_ADVANCE, useAutoAdvance } from "@/lib/autoAdvance";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import {
  buildLadder,
  categoryLabel,
  setPrompt,
  stationBreakLabel,
  stationGuide,
  stationLabel,
  stationTip,
  summarizeSession,
  summarizeStation,
  LONG_TARGET_FT,
  SETS_PER_STATION,
  type PuttStation,
  type PuttingSessionConfig,
  type SetResult,
  type StationResult,
} from "@/lib/putting";

// Per-ball make/miss row (checks then x's), in the same look as the range
// ball boxes: green check for holed, soft red X for missed. With no score
// yet (makes null) every box is an empty dashed circle. Purely cosmetic
// ordering: the data model stores a count, not a sequence.
function BallRow({ makes, ballCount, size = "sm" }: { makes: number | null; ballCount: number; size?: "sm" | "md" | "lg" }) {
  const dim = size === "sm" ? "h-4 w-4" : size === "md" ? "h-5 w-5" : "h-8 w-8";
  const icon = size === "sm" ? "h-2.5 w-2.5" : size === "md" ? "h-3 w-3" : "h-4 w-4";
  return (
    <div className={cn("flex flex-wrap justify-center", size === "lg" ? "gap-2" : "gap-1")}>
      {Array.from({ length: ballCount }, (_, i) => {
        if (makes === null) {
          return <span key={i} className={cn("rounded-full border-2 border-dashed border-border", dim)} />;
        }
        const made = i < makes;
        return (
          <span
            key={i}
            className={cn(
              "flex items-center justify-center rounded-full",
              dim,
              size === "lg" && "rr-pop",
              made ? "bg-ok/15 text-ok" : "bg-destructive/10 text-destructive/80",
            )}
          >
            {made ? <Check className={icon} strokeWidth={3} /> : <X className={icon} strokeWidth={3} />}
          </span>
        );
      })}
    </div>
  );
}

// Why and Good for a station, in a closed dropdown so the screen leads with
// the distance, the break and the score.
function DetailsDropdown({ why, good }: { why: string; good: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full max-w-[320px] text-left">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mx-auto flex h-9 items-center gap-1 px-3 text-[13px] font-bold text-primary"
      >
        Details <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-1 rounded-[14px] border border-border bg-card px-4 py-3">
          <p className="text-[13px] leading-snug text-muted-foreground"><span className="font-bold text-foreground">Why: </span>{why}</p>
          <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground"><span className="font-bold text-foreground">Good: </span>{good}</p>
        </div>
      )}
    </div>
  );
}

interface PuttingSessionViewProps {
  config: PuttingSessionConfig;
  stations: PuttStation[];
  results: StationResult[];
  currentSets: SetResult[];
  onProgress: (stations: PuttStation[], results: StationResult[], currentSets: SetResult[]) => void;
  onFinish: (results: StationResult[]) => void;
  onQuit: () => void;
  startEnding?: boolean; // open on the End pop up (the X on Home's Resume card)
}

export function PuttingSessionView({
  config,
  stations,
  results,
  currentSets,
  onProgress,
  onFinish,
  onQuit,
  startEnding = false,
}: PuttingSessionViewProps) {
  // Show the just-finished station's line score before moving on.
  const [showStationSummary, setShowStationSummary] = useState(false);
  const [lastStation, setLastStation] = useState<StationResult | null>(null);
  // Each station opens on a "go find this putt" screen; tapping Start drops
  // into the tap-to-score sets. Resets whenever a new station begins.
  const [stationStarted, setStationStarted] = useState(false);
  // The number just tapped: its button stays filled and the ball boxes show
  // the score while Next fills, so the press is obvious. Tapping another
  // number changes it. It goes in when the screen moves on.
  const [pending, setPending] = useState<number | null>(null);
  const advance = useAutoAdvance(() => {
    if (pending === null) return;
    setPending(null);
    recordMakes(pending);
  });

  const stationIdx = results.length;
  const station = stations[stationIdx];
  const setNumber = currentSets.length + 1;
  const isUnlimited = config.time === "unlimited";
  const isFinalSet = stationIdx === stations.length - 1 && setNumber >= SETS_PER_STATION;
  const isFinalPlannedStation = !isUnlimited && stationIdx === stations.length - 1;

  // New station: reset back to the intro screen.
  useEffect(() => {
    setStationStarted(false);
  }, [stationIdx]);

  // Fixed-time sessions end automatically once the planned ladder is done.
  useEffect(() => {
    if (!station && !isUnlimited && !showStationSummary) {
      onFinish(results);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station, isUnlimited, showStationSummary]);

  const withSet = (makes: number): SetResult[] => !station ? currentSets : [...currentSets, {
    minFt: station.minFt,
    maxFt: station.maxFt,
    category: station.category,
    setNumber,
    ballCount: config.ballCount,
    makes,
  }];

  const recordMakes = (makes: number) => {
    if (!station) return;
    const updatedSets = withSet(makes);
    if (updatedSets.length >= SETS_PER_STATION) {
      const stationResult: StationResult = { minFt: station.minFt, maxFt: station.maxFt, category: station.category, sets: updatedSets };
      const nextResults = [...results, stationResult];
      setLastStation(stationResult);
      setShowStationSummary(true);
      onProgress(stations, nextResults, []);
    } else {
      onProgress(stations, results, updatedSets);
    }
  };

  const tapMakes = (makes: number) => {
    setPending(makes);
    if (!isFinalSet) advance.start();
  };

  // Back asks first. Every set scored so far counts, a half done station included.
  const [endOpen, setEndOpen] = useState(startEnding);
  const setsSoFar = pending === null ? currentSets : withSet(pending);
  const scoredSoFar: StationResult[] = [
    ...results,
    ...(station && setsSoFar.length > 0
      ? [{ minFt: station.minFt, maxFt: station.maxFt, category: station.category, sets: setsSoFar }]
      : []),
  ];
  const puttsSoFar = summarizeSession(scoredSoFar).attempts;
  const askEnd = () => setEndOpen(true);
  const endDialog = (
    <AlertDialog open={endOpen} onOpenChange={setEndOpen}>
      <AlertDialogContent className="max-w-[400px] rounded-[28px]">
        <AlertDialogHeader>
          <AlertDialogTitle>End session?</AlertDialogTitle>
          <AlertDialogDescription>
            {puttsSoFar > 0
              ? `You've scored ${puttsSoFar} putts. Save what you've done, or throw it out.`
              : "No sets are scored yet, so there's nothing to save."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="grid grid-cols-2 gap-2 sm:grid sm:space-x-0">
          {puttsSoFar > 0 && (
            <button
              type="button"
              onClick={() => { setEndOpen(false); onFinish(scoredSoFar); }}
              className="type-button col-span-2 h-11 w-full whitespace-nowrap rounded-[14px] bg-primary px-4 text-primary-foreground active:opacity-90"
            >
              Save and finish
            </button>
          )}
          <button
            type="button"
            onClick={() => { setEndOpen(false); onQuit(); }}
            className="type-button h-11 w-full whitespace-nowrap rounded-[14px] border border-border px-4 text-muted-foreground active:bg-muted"
          >
            Discard
          </button>
          <AlertDialogCancel className="mt-0 h-11 w-full whitespace-nowrap rounded-[14px] sm:mt-0">Keep going</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const extendLadder = () => {
    onProgress([...stations, ...buildLadder(config.mode)], results, currentSets);
  };

  // ── Station line score, shown after the 3rd set
  if (showStationSummary && lastStation) {
    const summary = summarizeStation(lastStation.sets);
    return (
      <AppShell showBack onBack={askEnd}>
      {endDialog}
        <div className="flex flex-col items-center pt-10 text-center">
          <p className="text-primary type-label">
            {categoryLabel(lastStation.category)}
          </p>
          <h1 className="mt-2 font-stats text-[56px] leading-none">{lastStation.minFt}-{lastStation.maxFt} ft</h1>

          <div className="mt-6 w-full space-y-2">
            {lastStation.sets.map((s, i) => (
              <div key={i} className="rounded-[22px] border border-border bg-card px-4 py-3 flex items-center gap-3">
                <p className="text-muted-foreground shrink-0 w-12 text-left type-label">Set {i + 1}</p>
                <div className="flex-1 flex justify-center">
                  <BallRow makes={s.makes} ballCount={s.ballCount} />
                </div>
                <p className="font-stats text-[22px] tabular-nums text-primary shrink-0 w-12 text-right">{s.makes}/{s.ballCount}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-border bg-card px-8 py-5">
            <p className="font-stats text-[40px] leading-none tabular-nums text-primary">{summary.makes}/{summary.attempts}</p>
            <p className="mt-1 text-muted-foreground type-label">{summary.pct}%</p>
          </div>

          <div className="mt-8 w-full">
            <Button
              onClick={() => { setShowStationSummary(false); setLastStation(null); }}
              className="h-14 w-full rounded-[14px]"
            >
              {isFinalPlannedStation && !isUnlimited ? "See Results" : "Move to Next Station"}
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  // ── Unlimited: planned ladder exhausted, ask to keep going or finish
  if (!station && isUnlimited) {
    const summary = summarizeSession(results);
    return (
      <AppShell showBack onBack={askEnd}>
      {endDialog}
        <div className="flex flex-col items-center pt-10 text-center">
          <p className="text-muted-foreground type-label">Ladder Complete</p>
          <h1 className="mt-2 type-title">Keep going,<br />or call it?</h1>
          <div className="mt-6 rounded-2xl border border-border bg-card px-8 py-5">
            <p className="font-stats text-[40px] leading-none tabular-nums text-primary">{summary.makes}/{summary.attempts}</p>
            <p className="mt-1 text-muted-foreground type-label">{summary.pct}% so far</p>
          </div>
          <div className="mt-8 w-full space-y-3">
            <Button onClick={extendLadder} className="h-14 w-full rounded-[14px]">
              Keep Going
            </Button>
            <button
              type="button"
              onClick={() => onFinish(results)}
              className="h-12 w-full rounded-[14px] border border-border bg-card text-muted-foreground transition active:bg-muted type-button"
            >
              Finish Session
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  // ── Fixed-time, ladder exhausted: the useEffect above calls onFinish; render
  // nothing while that transition happens.
  if (!station) return null;

  // ── Station intro: "go find this putt" before any scoring starts
  if (!stationStarted) {
    return (
      <AppShell showBack onBack={askEnd}>
      {endDialog}
        <div className="flex flex-col min-h-[calc(100vh-10rem)] pt-6">
          <p className="text-muted-foreground type-label">
            Station {stationIdx + 1} of {stations.length}
          </p>

          <div className="flex flex-1 flex-col items-center justify-center text-center px-2">
            <p className="text-primary type-button">
              {categoryLabel(station.category)}
            </p>
            {/* clamp keeps "48-52 ft" from wrapping on 375px screens */}
            <h1 className="mt-3 font-stats leading-none text-[clamp(56px,19vw,80px)]">
              {stationLabel(station)}
            </h1>
            <p className="mt-2 type-card text-primary">{stationBreakLabel(station)}</p>

            <div className="mt-8 w-full max-w-[320px] rounded-2xl border border-primary/25 bg-primary/5 px-5 py-4">
              <div className="flex items-start gap-3 text-left">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <MapPin className="h-4 w-4 text-primary" />
                </span>
                <div>
                  <p className="text-primary type-label">Find your putt</p>
                  <p className="mt-1 text-[15px] leading-relaxed text-foreground">
                    {stationTip(station)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3 flex w-full justify-center">
              <DetailsDropdown key={stationIdx} {...stationGuide(station)} />
            </div>

            <div className="mt-6 flex items-center gap-2 text-[15px] font-semibold text-muted-foreground">
              <Flag className="h-4 w-4 text-primary" />
              {SETS_PER_STATION} sets · {config.ballCount} balls each
              {station.category === "long" && <span>· inside {LONG_TARGET_FT} ft counts</span>}
            </div>
          </div>

          <div className="pb-10">
            <Button
              onClick={() => setStationStarted(true)}
              className="h-16 w-full rounded-[14px] active:opacity-90 transition-opacity type-button"
            >
              I'm at My Putt · Start
            </Button>
          </div>
        </div>
      </AppShell>
    );
  }

  // ── Active set: distance + instruction + tap-a-number score entry
  const isLong = station.category === "long";
  return (
    <AppShell showBack onBack={askEnd}>
      {endDialog}
      <div className="flex flex-col min-h-[calc(100vh-10rem)]">
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground type-label">
            Station {stationIdx + 1} of {stations.length}
          </p>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center text-center px-2 py-2">
          <p className="text-primary type-label">
            {categoryLabel(station.category)}
          </p>
          <h1 className="mt-2 font-stats text-[64px] leading-none">{stationLabel(station)}</h1>
          <p className="mt-1 type-item text-muted-foreground">{stationBreakLabel(station)}</p>

          {/* Set progress: big, unmissable, with a segment tracker underneath. */}
          <div className="mt-3 flex flex-col items-center gap-2">
            <p className="font-stats text-[32px] leading-none tabular-nums text-primary">
              Set {setNumber} <span className="text-muted-foreground">of {SETS_PER_STATION}</span>
            </p>
            <div className="flex gap-1.5">
              {Array.from({ length: SETS_PER_STATION }, (_, i) => (
                <div
                  key={i}
                  className={cn(
                    "h-2 w-8 rounded-full",
                    i < currentSets.length ? "bg-primary" : i === currentSets.length ? "bg-primary/50" : "bg-muted",
                  )}
                />
              ))}
            </div>
            {setPrompt(setNumber, setNumber === SETS_PER_STATION) && (
              <p className={cn(
                "type-label",
                setNumber === SETS_PER_STATION ? "text-gold" : "text-muted-foreground",
              )}>
                {setPrompt(setNumber, setNumber === SETS_PER_STATION)}
              </p>
            )}
          </div>

          <p className="mt-3 text-[15px] text-muted-foreground max-w-[300px] leading-relaxed">
            {isLong
              ? `Putt all ${config.ballCount} balls. How many finished inside ${LONG_TARGET_FT} ft?`
              : `Putt all ${config.ballCount} balls. How many did you make?`}
          </p>

          {/* The set's ball boxes: empty until a number is tapped, then a green
              check for each one holed and a soft red X for each miss. */}
          <div className="mt-3 w-full max-w-[340px]" aria-live="polite">
            <p className={cn("font-stats text-[22px] leading-none tabular-nums", pending === null ? "text-muted-foreground" : "text-foreground")}>
              {pending ?? "–"} of {config.ballCount} {isLong ? `inside ${LONG_TARGET_FT} ft` : "holed"}
            </p>
            <div className="mt-2.5">
              <BallRow key={pending ?? "empty"} makes={pending} ballCount={config.ballCount} size="lg" />
            </div>
          </div>

          {/* Score entry: high-contrast, oversized targets (used outdoors in
              sunlight). Zero sits apart: "none dropped" is its own outcome. */}
          <div {...KEEP_ADVANCE} className="mt-4 w-full max-w-[340px] space-y-2.5">
            <div className="grid grid-cols-4 gap-2.5">
              {Array.from({ length: config.ballCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => tapMakes(n)}
                  aria-pressed={pending === n}
                  className={cn(
                    "h-16 rounded-[14px] border-2 font-stats text-[24px] tabular-nums transition-colors",
                    pending === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground active:border-primary active:bg-primary active:text-primary-foreground",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => tapMakes(0)}
              aria-pressed={pending === 0}
              className={cn(
                "h-12 w-full rounded-[14px] border-2 transition-colors type-chip",
                pending === 0
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-dashed border-border bg-transparent text-muted-foreground active:bg-muted",
              )}
            >
              {isLong ? "None inside" : "Missed 'em all"} · 0
            </button>
          </div>
          <NextButton advance={advance} disabled={pending === null} className="mt-2.5 max-w-[340px]">
            {setNumber < SETS_PER_STATION ? "Next set" : "Next"}
          </NextButton>
        </div>
      </div>
    </AppShell>
  );
}
