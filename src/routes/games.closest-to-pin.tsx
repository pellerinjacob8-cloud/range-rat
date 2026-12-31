import { createFileRoute } from "@tanstack/react-router";
import { track, useTrackOnce } from "@/lib/trackEvent";
import { useEffect, useState } from "react";
import { saveActiveMarker } from "@/lib/active-session";
import { Minus, Plus, Sparkles, Star, Trophy, Undo2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GameIntro, HowToButton } from "@/components/HowTo";
import { QuitGameButton } from "@/components/QuitGameButton";
import { Button } from "@/components/ui/button";
import { NextButton } from "@/components/NextButton";
import { KEEP_ADVANCE, useAutoAdvance } from "@/lib/autoAdvance";
import { Input } from "@/components/ui/input";
import { loadProfileName } from "@/lib/profile";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/games/closest-to-pin")({
  head: () => ({
    meta: [
      { title: "Range Rat: Closest to Pin" },
      {
        name: "description",
        content: "Two-player Closest to Pin scorekeeper. Set a target score and play.",
      },
      { property: "og:title", content: "Range Rat: Closest to Pin" },
      {
        property: "og:description",
        content: "Tap who won each round. First to the target score wins.",
      },
    ],
  }),
  component: ClosestToPin,
});

interface MatchConfig {
  p1: string;
  p2: string;
  target: number;
  balls: number; // hit by each player every round
}

type Round = 0 | 1 | "tie";

function ClosestToPin() {
  const [config, setConfig] = useState<MatchConfig | null>(null);
  // history[i] is the winner index (0 or 1) for round i+1, or a tie (no point).
  const [history, setHistory] = useState<Round[]>([]);
  // Who won this pin. The point goes in when the screen moves on, so another
  // tap can still change it.
  const [picked, setPicked] = useState<Round | null>(null);
  const advance = useAutoAdvance(() => {
    if (picked === null) return;
    setHistory((h) => [...h, picked]);
    setPicked(null);
  });

  useEffect(() => {
    if (config) {
      saveActiveMarker({
        type: "ctp",
        route: "/games/closest-to-pin",
        label: "Closest to Pin",
        subtitle: "Game in progress",
      });
    }
  }, [config]);

  if (!config) {
    return <SetupView onStart={(c) => { setConfig(c); track("game_started", { game: "closest_to_pin" }); }} />;
  }

  const score = [0, 0];
  history.forEach((w) => {
    if (w !== "tie") score[w] += 1;
  });

  const winnerIdx = score[0] >= config.target ? 0 : score[1] >= config.target ? 1 : null;

  if (winnerIdx !== null) {
    return (
      <WinnerView
        config={config}
        score={score as [number, number]}
        winnerIdx={winnerIdx}
        onPlayAgain={() => { setHistory([]); track("game_started", { game: "closest_to_pin" }); }}
        onNewMatch={() => {
          setConfig(null);
          setHistory([]);
        }}
      />
    );
  }

  const round = history.length + 1;

  // The point that wins the game waits for See results.
  const winsGame = (player: Round | null) => player !== null && player !== "tie" && score[player] + 1 >= config.target;
  const awardPoint = (player: Round) => {
    setPicked(player);
    if (winsGame(player)) advance.cancel();
    else advance.start();
  };

  // Players data for the new vertical layout
  const players = [
    { id: 0 as 0 | 1, name: config.p1, score: score[0] },
    { id: 1 as 0 | 1, name: config.p2, score: score[1] },
  ];

  const maxScore = Math.max(score[0], score[1]);

  return (
    <AppShell showBack backTo="/games" headerAction={<HowToButton game="closest-to-pin" />}>
      {/* Header */}
      <div className="py-2 flex items-end justify-between">
        <div>
          <p className="text-muted-foreground type-label">Pin #</p>
          <span className="font-stats text-[44px] leading-none tabular-nums text-foreground">{round}</span>
        </div>
        <div className="text-right">
          <p className="text-muted-foreground type-label">Race to</p>
          <span className="font-stats text-[44px] leading-none tabular-nums text-primary">{config.target}</span>
        </div>
      </div>
      <hr className="border-border" />

      {/* Player rows */}
      <div className="mt-4 space-y-3">
        {players.map((player) => {
          const isLeading = player.score > 0 && player.score === maxScore && player.score > (player.id === 0 ? score[1] : score[0]);
          return (
            <div
              key={player.id}
              className={cn(
                "rounded-3xl p-4 border flex items-center gap-3 transition-all",
                isLeading
                  ? "bg-primary text-primary-foreground border-primary shadow-[0_10px_25px_-16px_rgba(13,45,90,0.5)]"
                  : "bg-card text-foreground border-border"
              )}
            >
              {/* Player info */}
              <div className="flex-1 min-w-0">
                <p className={cn("type-tag", isLeading ? "text-white/65" : "text-muted-foreground")}>
                  {isLeading ? "★ Leading" : "Player"}
                </p>
                <p className="mt-1 type-card">
                  {player.name}
                </p>
                {/* Dots progress */}
                <div className="mt-2 flex gap-1.5">
                  {Array.from({ length: config.target }).map((_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        "inline-block w-2 h-2 rounded-full",
                        idx < player.score
                          ? (isLeading ? "bg-white" : "bg-primary")
                          : (isLeading ? "bg-white/22" : "bg-border")
                      )}
                    />
                  ))}
                </div>
              </div>
              {/* Score */}
              <div className="min-w-[72px] text-right">
                <span className={cn("font-stats text-[68px] leading-none tabular-nums", isLeading ? "text-white" : "text-primary")}>
                  {player.score}
                </span>
              </div>
              {/* Steppers, these are visual only for display; awardPoint is the real action */}
              <div className="flex flex-col gap-1.5">
                <button
                  {...KEEP_ADVANCE}
                  onClick={() => awardPoint(player.id)}
                  className={cn(
                    "w-10 h-10 rounded-[12px] flex items-center justify-center disabled:opacity-50",
                    isLeading
                      ? "bg-white/18 border border-white/20 text-white"
                      : "bg-primary text-primary-foreground"
                  )}
                >
                  <Plus className="h-5 w-5" strokeWidth={2} />
                </button>
                <button
                  onClick={() => {
                    if (picked === player.id) { setPicked(null); return; }
                    // decrement: remove last point for this player from history
                    const lastIdx = [...history].reverse().findIndex((w) => w === player.id);
                    if (lastIdx === -1) return;
                    const realIdx = history.length - 1 - lastIdx;
                    setHistory((h) => [...h.slice(0, realIdx), ...h.slice(realIdx + 1)]);
                  }}
                  disabled={picked === null ? player.score === 0 : picked !== player.id}
                  className={cn(
                    "w-10 h-10 rounded-[12px] flex items-center justify-center disabled:opacity-30",
                    isLeading
                      ? "bg-white/8 border border-white/15 text-white/70"
                      : "bg-card border border-border text-muted-foreground"
                  )}
                >
                  <Minus className="h-[18px] w-[18px]" strokeWidth={2} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Award round */}
      <p className="text-center text-muted-foreground mt-5 mb-2.5 type-tag">
        Who won the round?
      </p>
      <p className="-mt-1 mb-3 text-center text-[13px] text-muted-foreground">
        {config.balls === 1 ? "One ball each. Closest wins." : `${config.balls} balls each. The closest ball wins.`}
      </p>
      <div {...KEEP_ADVANCE} className="grid grid-cols-2 gap-2.5">
        {players.map((p) => (
          <button
            key={p.id}
            onClick={() => awardPoint(p.id)}
            aria-pressed={picked === p.id}
            className={cn("h-14 rounded-[14px] border transition type-chip", picked === p.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card active:bg-muted")}
          >
            {p.name} won
          </button>
        ))}
        <button
          onClick={() => awardPoint("tie")}
          aria-pressed={picked === "tie"}
          className={cn("col-span-2 h-12 rounded-[14px] border transition type-chip", picked === "tie" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground active:bg-muted")}
        >
          Tie, no point
        </button>
      </div>
      <NextButton advance={advance} disabled={picked === null} className="mt-2.5">
        {winsGame(picked) ? "See results" : "Next pin"}
      </NextButton>

      {/* Undo */}
      {history.length > 0 || picked !== null ? (
        <button
          onClick={() => (picked !== null ? setPicked(null) : setHistory((h) => h.slice(0, -1)))}
          className="text-[13px] font-semibold text-muted-foreground flex items-center gap-1.5 justify-center mt-4"
        >
          <Undo2 className="h-4 w-4" /> {picked !== null ? "Undo" : "Undo last round"}
        </button>
      ) : null}

      <div className="mt-10">
        <QuitGameButton
          onBeforeQuit={() => {
            advance.cancel();
            setPicked(null);
            setConfig(null);
            setHistory([]);
          }}
        />
      </div>
    </AppShell>
  );
}

function SetupView({ onStart }: { onStart: (c: MatchConfig) => void }) {
  const [p1, setP1] = useState(() => loadProfileName() || "Player 1");
  const [p2, setP2] = useState("Player 2");
  const [target, setTarget] = useState(5);
  const [balls, setBalls] = useState(1);

  const valid = p1.trim().length > 0 && p2.trim().length > 0 && target >= 1;

  return (
    <AppShell showBack backTo="/games">
      <GameIntro game="closest-to-pin" auto />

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

        <div className="grid grid-cols-2 gap-3">
          <Stepper label="Winning score" value={target} min={1} max={21} onChange={setTarget} />
          <Stepper label="Balls each" value={balls} min={1} max={10} onChange={setBalls} />
        </div>

        <Button
          size="lg"
          disabled={!valid}
          onClick={() =>
            onStart({ p1: p1.trim(), p2: p2.trim(), target, balls })
          }
          className="h-14 w-full rounded-[14px]"
        >
          Start Game
        </Button>

        <QuitGameButton />
      </div>
    </AppShell>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const btn = "flex h-14 w-12 shrink-0 items-center justify-center text-foreground active:bg-muted disabled:opacity-30";
  return (
    <div>
      <p className="text-muted-foreground type-label">{label}</p>
      <div className="mt-2 flex items-center justify-between overflow-hidden rounded-[14px] border border-border bg-card">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label}: one less`} className={btn}>
          <Minus className="h-5 w-5" />
        </button>
        <p className="font-stats text-4xl leading-none" aria-live="polite">{value}</p>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label}: one more`} className={btn}>
          <Plus className="h-5 w-5" />
        </button>
      </div>
    </div>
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
  useTrackOnce("game_completed", { game: "closest_to_pin", score_or_result: `${winnerScore}-${loserScore}` });

  return (
    <AppShell showBack backTo="/games">
      <div className="flex flex-col items-center pt-8 text-center animate-[fade-in_0.4s_ease-out]">
        <div className="relative flex h-28 w-28 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg animate-[scale-in_0.35s_ease-out]">
          <Trophy className="h-14 w-14" />
          <Star
            className="absolute -right-2 -top-2 h-7 w-7 fill-primary text-primary animate-[scale-in_0.5s_ease-out]"
            aria-hidden
          />
          <Star
            className="absolute -left-3 top-2 h-5 w-5 fill-primary text-primary animate-[scale-in_0.6s_ease-out]"
            aria-hidden
          />
          <Sparkles
            className="absolute -bottom-2 right-0 h-6 w-6 text-primary animate-[scale-in_0.55s_ease-out]"
            aria-hidden
          />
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
              <p className="mt-1 font-stats text-4xl">
                {winnerScore}
              </p>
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
            New match
          </Button>
          <QuitGameButton />
        </div>
      </div>
    </AppShell>
  );
}
