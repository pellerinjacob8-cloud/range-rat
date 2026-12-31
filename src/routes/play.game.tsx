import { createFileRoute } from "@tanstack/react-router";
import { track, useTrackOnce } from "@/lib/trackEvent";
import { useEffect, useState } from "react";
import { Check, Minus, Plus, Trophy, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GameIntro, HowToButton } from "@/components/HowTo";
import { QuitGameButton } from "@/components/QuitGameButton";
import { Button } from "@/components/ui/button";
import { NextButton } from "@/components/NextButton";
import { KEEP_ADVANCE, useAutoAdvance } from "@/lib/autoAdvance";
import { Input } from "@/components/ui/input";
import { generateShot, type Shot, type GenerateShotOptions } from "@/lib/shots";
import { loadPlayRange } from "@/lib/randomTargets";
import { deriveStyle } from "@/lib/drills";
import { fetchProfile, fetchPlayableBag, fetchYardages } from "@/lib/db";
import { saveActiveMarker } from "@/lib/active-session";
import { ShotCard } from "./play.solo";
import { loadProfileName } from "@/lib/profile";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/play/game")({
  head: () => ({
    meta: [
      { title: "Range Rat: Random Practice (Game Mode)" },
      {
        name: "description",
        content: "Two players, same random shot. First to the target score wins.",
      },
    ],
  }),
  component: GamePage,
});

interface MatchConfig {
  p1: string;
  p2: string;
  target: number;
}

type Pick = "yes" | "no" | null;

function GamePage() {
  const [config, setConfig] = useState<MatchConfig | null>(null);
  const [shotOpts, setShotOpts] = useState<GenerateShotOptions>({});
  const [shot, setShot] = useState<Shot>(() => generateShot({ range: loadPlayRange() }));
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const [picks, setPicks] = useState<[Pick, Pick]>([null, null]);
  // Both picks in: the point shows right away and goes in when the screen
  // moves on, so a pick can still be changed. Both made or both missed: no point.
  const scoreWith = (p: [Pick, Pick]): [number, number] =>
    p[0] === null || p[1] === null || p[0] === p[1]
      ? score
      : p[0] === "yes" ? [score[0] + 1, score[1]] : [score[0], score[1] + 1];
  const shownScore = scoreWith(picks);
  const bothIn = picks[0] !== null && picks[1] !== null;
  const advance = useAutoAdvance(() => {
    if (!bothIn) return;
    setScore(shownScore);
    setPicks([null, null]);
    setShot(generateShot(shotOpts));
  });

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

  const winnerIdx: 0 | 1 | null =
    config && score[0] >= config.target
      ? 0
      : config && score[1] >= config.target
        ? 1
        : null;

  if (!config) {
    return <SetupView onStart={(c) => {
      track("game_started", { game: "random_practice_game" });
      setConfig(c);
      saveActiveMarker({
        type: "play-game",
        route: "/play",
        label: "Game Mode",
        subtitle: `${c.p1} vs ${c.p2} - First to ${c.target}`,
      });
    }} />;
  }

  if (winnerIdx !== null) {
    return (
      <WinnerView
        config={config}
        score={score}
        winnerIdx={winnerIdx}
        onPlayAgain={() => {
          track("game_started", { game: "random_practice_game" });
          setScore([0, 0]);
          setPicks([null, null]);
          setShot(generateShot(shotOpts));
        }}
        onNewMatch={() => {
          setConfig(null);
          setScore([0, 0]);
          setPicks([null, null]);
          setShot(generateShot(shotOpts));
        }}
      />
    );
  }

  const setPick = (player: 0 | 1, pick: Pick) => {
    const next: [Pick, Pick] = player === 0 ? [pick, picks[1]] : [picks[0], pick];
    setPicks(next);
    // The point that wins the match waits for See results.
    if (next[0] !== null && next[1] !== null && Math.max(...scoreWith(next)) < config.target) advance.start();
    else advance.cancel();
  };

  return (
    <AppShell showBack backTo="/play" headerAction={<HowToButton game="random-game" />}>
      <div className="grid grid-cols-2 gap-3">
        <ScoreHeader name={config.p1} score={shownScore[0]} leading={shownScore[0] > shownScore[1]} />
        <ScoreHeader name={config.p2} score={shownScore[1]} leading={shownScore[1] > shownScore[0]} />
      </div>
      <p className="mt-2 text-center text-muted-foreground type-label">
        First to {config.target}
      </p>

      <ShotCard shot={shot} />

      <div {...KEEP_ADVANCE} className="mt-3 space-y-2.5">
        <PlayerPicker
          name={config.p1}
          pick={picks[0]}
          onYes={() => setPick(0, "yes")}
          onNo={() => setPick(0, "no")}
        />
        <PlayerPicker
          name={config.p2}
          pick={picks[1]}
          onYes={() => setPick(1, "yes")}
          onNo={() => setPick(1, "no")}
        />
      </div>

      <NextButton advance={advance} disabled={!bothIn} className="mt-2.5">
        {Math.max(...shownScore) >= config.target ? "See results" : "Next shot"}
      </NextButton>

      <div className="mt-8">
        <QuitGameButton />
      </div>
    </AppShell>
  );
}

function ScoreHeader({
  name,
  score,
  leading,
}: {
  name: string;
  score: number;
  leading: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-3 transition",
        leading ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
      )}
    >
      <p
        className={cn(
          "truncate type-label",
          leading ? "text-primary-foreground/80" : "text-muted-foreground",
        )}
      >
        {name}
      </p>
      <p className="mt-1 font-stats text-3xl leading-none">{score}</p>
    </div>
  );
}

function PlayerPicker({
  name,
  pick,
  onYes,
  onNo,
}: {
  name: string;
  pick: Pick;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-2.5">
      <p className="truncate px-1 text-muted-foreground type-chip">
        {name}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          onClick={onYes}
          aria-pressed={pick === "yes"}
          className={cn(
            "flex h-12 items-center justify-center gap-2 rounded-[14px] border type-button transition",
            pick === "yes"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background",
            pick === "no" && "opacity-40",
          )}
        >
          <Check className="h-5 w-5" /> Yes
        </button>
        <button
          onClick={onNo}
          aria-pressed={pick === "no"}
          className={cn(
            "flex h-12 items-center justify-center gap-2 rounded-[14px] border type-button transition",
            pick === "no" ? "border-foreground bg-muted" : "border-border bg-background",
            pick === "yes" && "opacity-40",
          )}
        >
          <X className="h-5 w-5" /> No
        </button>
      </div>
    </div>
  );
}

function SetupView({ onStart }: { onStart: (c: MatchConfig) => void }) {
  const [p1, setP1] = useState(() => loadProfileName() || "Player 1");
  const [p2, setP2] = useState("Player 2");
  const [target, setTarget] = useState(5);

  const valid = p1.trim().length > 0 && p2.trim().length > 0 && target >= 1;

  return (
    <AppShell showBack backTo="/play">
      <GameIntro game="random-game" auto />

      <div className="mt-6 space-y-5">
        <div>
          <label className="text-muted-foreground type-label">
            Player 1
          </label>
          <Input
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            className="mt-2 h-12 text-[17px]"
            placeholder="Player 1"
          />
        </div>
        <div>
          <label className="text-muted-foreground type-label">
            Player 2
          </label>
          <Input
            value={p2}
            onChange={(e) => setP2(e.target.value)}
            className="mt-2 h-12 text-[17px]"
            placeholder="Player 2"
          />
        </div>

        <div>
          <p className="text-muted-foreground type-label">
            Winning score
          </p>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTarget((t) => Math.max(1, t - 1))}
              className="flex h-14 w-14 items-center justify-center rounded-[14px] border border-border bg-card active:bg-muted"
              aria-label="Decrease"
            >
              <Minus className="h-5 w-5" />
            </button>
            <div className="flex-1 rounded-[14px] border border-border bg-card py-3 text-center">
              <p className="font-stats text-4xl leading-none">
                {target}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTarget((t) => Math.min(21, t + 1))}
              className="flex h-14 w-14 items-center justify-center rounded-[14px] border border-border bg-card active:bg-muted"
              aria-label="Increase"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        <Button
          size="lg"
          disabled={!valid}
          onClick={() => onStart({ p1: p1.trim(), p2: p2.trim(), target })}
          className="h-14 w-full rounded-[14px]"
        >
          Start Game
        </Button>

        <QuitGameButton />
      </div>
    </AppShell>
  );
}

function WinnerView({
  config,
  score,
  winnerIdx,
  onPlayAgain,
  onNewMatch,
}: {
  config: MatchConfig;
  score: [number, number];
  winnerIdx: 0 | 1;
  onPlayAgain: () => void;
  onNewMatch: () => void;
}) {
  const winnerName = winnerIdx === 0 ? config.p1 : config.p2;
  const loserName = winnerIdx === 0 ? config.p2 : config.p1;
  const winnerScore = score[winnerIdx];
  const loserScore = score[winnerIdx === 0 ? 1 : 0];
  useTrackOnce("game_completed", { game: "random_practice_game", score_or_result: `${winnerScore}-${loserScore}` });

  return (
    <AppShell showBack backTo="/play">
      <div className="flex flex-col items-center pt-8 text-center animate-[fade-in_0.4s_ease-out]">
        <div className="flex h-28 w-28 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg animate-[scale-in_0.35s_ease-out]">
          <Trophy className="h-14 w-14" />
        </div>
        <p className="mt-6 text-muted-foreground type-label">
          Winner
        </p>
        <h1 className="mt-3 type-hero break-words">
          {winnerName}
        </h1>

        <div className="mt-8 w-full rounded-2xl border border-border bg-card p-5">
          <p className="text-muted-foreground type-label">
            Final Score
          </p>
          <div className="mt-3 grid grid-cols-2 gap-4 text-left">
            <div>
              <p className="truncate text-primary type-label">
                {winnerName}
              </p>
              <p className="mt-1 font-stats text-4xl">{winnerScore}</p>
            </div>
            <div>
              <p className="truncate text-muted-foreground type-label">
                {loserName}
              </p>
              <p className="mt-1 font-stats text-4xl text-muted-foreground">
                {loserScore}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 w-full space-y-3">
          <Button
            onClick={onPlayAgain}
            className="h-14 w-full rounded-[14px]"
          >
            Play Again
          </Button>
          <Button
            variant="outline"
            onClick={onNewMatch}
            className="h-14 w-full rounded-[14px]"
          >
            New Match
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
