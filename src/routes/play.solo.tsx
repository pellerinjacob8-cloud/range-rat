import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { track, useTrackOnce } from "@/lib/trackEvent";
import { useEffect, useState } from "react";
import { saveActiveMarker, clearActiveSession } from "@/lib/active-session";
import { Check, ChevronLeft, Flag, RotateCcw, Trophy, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HowToButton } from "@/components/HowTo";
import { Button } from "@/components/ui/button";
import { NextButton } from "@/components/NextButton";
import { KEEP_ADVANCE, useAutoAdvance } from "@/lib/autoAdvance";
import { generateShot, type Shot, type GenerateShotOptions } from "@/lib/shots";
import { loadPlayRange } from "@/lib/randomTargets";
import { deriveStyle } from "@/lib/drills";
import { fetchProfile, fetchPlayableBag, fetchYardages } from "@/lib/db";
import { loadProfileName } from "@/lib/profile";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/play/solo")({
  head: () => ({
    meta: [
      { title: "Range Rat: Random Practice (Solo)" },
      {
        name: "description",
        content: "Random clubs, shapes, and distances. Track your make percentage.",
      },
    ],
  }),
  component: SoloPage,
});

interface Attempt {
  shot: Shot;
  made: boolean;
}

function SoloPage() {
  const navigate = useNavigate();
  const [shotOpts, setShotOpts] = useState<GenerateShotOptions>({});
  const [shot, setShot] = useState<Shot>(() => generateShot({ range: loadPlayRange() }));
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [resolved, setResolved] = useState(false);
  const [summary, setSummary] = useState(false);
  const nextShot = () => {
    setShot(generateShot(shotOpts));
    setResolved(false);
  };
  const advance = useAutoAdvance(nextShot);
  // The answer for the shot on screen. Another tap changes it.
  const answer = resolved ? attempts[attempts.length - 1]?.made ?? null : null;

  const made = attempts.filter((a) => a.made).length;
  const total = attempts.length;
  const pct = total === 0 ? 0 : Math.round((made / total) * 100);

  useEffect(() => {
    const opts: GenerateShotOptions = { range: loadPlayRange() };
    Promise.all([fetchProfile(), fetchPlayableBag(), fetchYardages().catch(() => ({}))]).then(([profile, bag, yardages]) => {
      if (bag.length > 0) opts.bag = bag;
      opts.yardages = yardages;
      if (profile?.handicap !== undefined) opts.style = deriveStyle(profile.handicap);
      setShotOpts(opts);
      setShot(generateShot(opts));
    });
  }, []);

  useTrackOnce("game_started", { game: "random_practice_solo" });

  useEffect(() => {
    saveActiveMarker({
      type: "play-solo",
      route: "/play",
      label: "Random Practice",
      subtitle: "Session in progress",
    });
  }, []);

  const record = (didMake: boolean) => {
    setAttempts((a) => [...(resolved ? a.slice(0, -1) : a), { shot, made: didMake }]);
    setResolved(true);
    advance.start();
  };

  if (summary) {
    const name = loadProfileName();
    return (
      <AppShell showBack backTo="/play">
        <div className="pt-2">
          <p className="text-muted-foreground type-label">
            Session Summary
          </p>
          <h1 className="mt-2 type-title">
            {name ? `Nice work, ${name}.` : "Nice work."}
          </h1>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3">
          <SummaryStat label="Attempted" value={total} />
          <SummaryStat label="Made" value={made} />
          <SummaryStat label="Success" value={`${pct}%`} />
        </div>

        <div className="mt-6 space-y-2">
          {attempts.length === 0 ? (
            <p className="text-[15px] text-muted-foreground">No shots yet.</p>
          ) : (
            attempts
              .slice()
              .reverse()
              .map((a, i) => (
                <div
                  key={`${a.shot.id}-${i}`}
                  className="flex items-center justify-between rounded-[22px] border border-border bg-card p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-base">
                      {a.shot.club} · {a.shot.distance}y
                    </p>
                    <p className="truncate text-[13px] text-muted-foreground">{a.shot.shape}</p>
                  </div>
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                      a.made
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {a.made ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
                  </span>
                </div>
              ))
          )}
        </div>

        <div className="mt-8 space-y-3">
          <Button
            onClick={() => { if (resolved) nextShot(); setSummary(false); }}
            className="h-14 w-full rounded-[14px]"
          >
            Keep Going
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              track("game_started", { game: "random_practice_solo" });
              setAttempts([]);
              setShot(generateShot(shotOpts));
              setResolved(false);
              setSummary(false);
            }}
            className="h-14 w-full rounded-[14px]"
          >
            <RotateCcw className="mr-2 h-4 w-4" /> New Session
          </Button>
          <button
            type="button"
            onClick={() => { clearActiveSession(); navigate({ to: "/" }); }}
            className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-card px-4 py-3 text-muted-foreground transition type-button"
          >
            <Flag className="h-4 w-4" /> Done
          </button>
        </div>
      </AppShell>
    );
  }

  // Parse club string into number part and type part
  const clubParts = shot.club.match(/^(\d[\d-]*)[\s-]+(.+)$/);
  const clubNumber = clubParts ? clubParts[1] : "";
  const clubType = clubParts ? clubParts[2] : shot.club;

  return (
    <div className="min-h-screen bg-[#0A1530] text-white flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 h-14 flex items-center justify-between px-4 border-b border-white/[0.08] bg-[#0A1530]/88 backdrop-blur">
        <button
          type="button"
          onClick={() => navigate({ to: "/play" })}
          className="text-white/70 flex items-center gap-1.5 type-button"
        >
          <ChevronLeft className="h-5 w-5" /> Back
        </button>
        <span className="text-white type-label">Range Rat</span>
        <div className="flex w-16 justify-end">
          <HowToButton game="random-solo" className="text-white/70 active:bg-white/10" />
        </div>
      </header>

      <main className="flex-1 px-4 pb-24 pt-4 max-w-[430px] w-full mx-auto">
        {/* Header area */}
        <p className="text-white/50 type-label">
          Shot {resolved ? total : total + 1}{shotOpts.range ? ` · ${shotOpts.range.min} to ${shotOpts.range.max} yds` : ""}
        </p>
        <h1 className="mt-1.5 type-title text-white">Commit to it</h1>

        {/* Shot card */}
        <div className="mt-6 rounded-[22px] bg-gradient-to-b from-white/[0.07] to-white/[0.02] border border-white/10 p-6 text-center">
          <p className="text-white/50 type-tag">Random Shot</p>
          <div className="mt-5 mb-1">
            {clubNumber ? (
              <span className="font-stats text-[104px] leading-none tabular-nums text-white">{clubNumber}</span>
            ) : null}
            <p className={cn("type-title text-white", clubNumber && "mt-1")}>{clubType}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-5">
            <ShotBox label="Shape" value={shot.shape} />
            <ShotBox label="Distance" value={shot.distance} unit="YD" />
          </div>
        </div>

        {/* Yes / No buttons */}
        <div {...KEEP_ADVANCE} className="grid grid-cols-2 gap-2.5 mt-7">
          <button
            type="button"
            aria-pressed={answer === false}
            onClick={() => record(false)}
            className={cn("h-16 rounded-[14px] border text-white flex items-center justify-center gap-2 transition-colors type-button", answer === false ? "border-white bg-white/25" : "border-white/[0.12] bg-white/[0.06]", answer === true && "opacity-40")}
          >
            <X className="h-[18px] w-[18px]" /> No
          </button>
          <button
            type="button"
            aria-pressed={answer === true}
            onClick={() => record(true)}
            className={cn("h-16 rounded-[14px] bg-white border-none text-[#0D2D5A] flex items-center justify-center gap-2 type-button", answer === false && "opacity-40")}
          >
            <Check className="h-[18px] w-[18px]" /> Yes
          </button>
        </div>

        <NextButton advance={advance} disabled={!resolved} className="mt-2.5 border border-white/15 bg-[#0D2D5A] text-white">
          Next shot
        </NextButton>

        {/* Stats strip */}
        <div className="mt-5 rounded-[22px] bg-white/5 border border-white/[0.08] grid grid-cols-3 divide-x divide-white/[0.08] px-4 py-3.5">
          {[
            { label: "Attempts", value: total },
            { label: "Made", value: made },
            { label: "Make %", value: `${pct}%` },
          ].map(s => (
            <div key={s.label} className="text-center px-2">
              <p className="text-white/55 type-tag">{s.label}</p>
              <p className="mt-1"><span className="font-stats text-[26px] text-white tabular-nums">{s.value}</span></p>
            </div>
          ))}
        </div>

        {/* End session / quit */}
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={() => {
              track("game_completed", { game: "random_practice_solo", score_or_result: `${made}/${total}` });
              setSummary(true);
            }}
            disabled={total === 0}
            className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-white/15 bg-white/[0.06] px-4 py-3 text-white/70 transition disabled:opacity-50 type-button"
          >
            <Trophy className="h-4 w-4" /> End Session
          </button>
          <button
            type="button"
            onClick={() => { clearActiveSession(); navigate({ to: "/" }); }}
            className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-white/10 bg-transparent px-4 py-3 text-white/40 transition type-button"
          >
            Quit
          </button>
        </div>
      </main>
    </div>
  );
}

function ShotBox({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  return (
    <div className="rounded-[14px] bg-white/[0.06] border border-white/[0.08] py-3.5 px-3 text-center">
      <p className="text-white/55 type-tag">{label}</p>
      <p className="mt-2 leading-none">
        <span className="font-stats text-[32px] text-white tabular-nums">{value}</span>
        {unit && <span className="text-[11px] font-bold tracking-[0.12em] ml-1 text-white/55">{unit}</span>}
      </p>
    </div>
  );
}

function SummaryStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-[22px] border border-border bg-card p-3 text-center">
      <p className="text-muted-foreground type-tag">
        {label}
      </p>
      <p className="mt-1 font-stats text-2xl">{value}</p>
    </div>
  );
}

export { ShotBox };

// Kept for play.game.tsx compatibility
import { Target } from "lucide-react";
export function ShotCard({ shot }: { shot: Shot }) {
  return (
    <div
      key={shot.id}
      className="mt-3 rounded-2xl border border-border bg-card p-4 animate-[fade-in_0.25s_ease-out]"
    >
      <div className="flex items-center gap-2 text-muted-foreground type-label">
        <Target className="h-3.5 w-3.5" /> Random Shot
      </div>
      <p className="mt-3 type-hero">{shot.club}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-[14px] bg-muted p-3">
          <p className="text-muted-foreground type-label">
            SHAPE + HEIGHT
          </p>
          <p className="mt-1 type-card">{shot.shape}</p>
        </div>
        <div className="rounded-[14px] bg-muted p-3">
          <p className="text-muted-foreground type-label">
            Distance
          </p>
          <p className="mt-1 font-stats text-xl">{shot.distance} yds</p>
        </div>
      </div>
    </div>
  );
}
