import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronRight, CircleDot, Flag, Grid3x3, Lock, Shuffle, Target, Zap } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";

export const Route = createFileRoute("/games")({
  head: () => ({
    meta: [
      { title: "Range Rat: Games" },
      {
        name: "description",
        content: "Quick range games to play with a friend. Keep score, settle bets.",
      },
      { property: "og:title", content: "Range Rat: Games" },
      { property: "og:description", content: "Range games with built-in scoreboards." },
    ],
  }),
  component: GamesPage,
});

function GamesPage() {
  const { pathname } = useLocation();
  const { isPro } = useAuth();
  const [proFeature, setProFeature] = useState<string | null>(null);

  if (pathname !== "/games") {
    return <Outlet />;
  }

  return (
    <AppShell>
      <div className="pt-2">
        <p className="text-muted-foreground type-label">Compete</p>
        <h1 className="mt-1 type-title">Games</h1>
        <p className="mt-2.5 text-[13px] text-muted-foreground">Friendly bets and bragging rights.</p>
      </div>

      <div className="mt-6 space-y-4">
        {/* Closest to Pin, free */}
        <Link
          to="/games/closest-to-pin"
          className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Flag className="h-6 w-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-primary type-tag">2 PLAYERS · QUICK</p>
              <h2 className="type-card">Closest to Pin</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                Two players. First to the target score wins.
              </p>
            </div>
            <ChevronRight className="h-6 w-6 text-muted-foreground" />
          </div>
        </Link>

        {/* Up and Down, free (chipping game with friends) */}
        <Link
          to="/chipping"
          search={{ play: "updown" }}
          className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition"
        >
          <div className="flex items-center gap-4">
            <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <CircleDot className="h-6 w-6" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-primary type-tag">2 TO 4 PLAYERS · CHIPPING</p>
              <h2 className="type-card">Up and Down</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                Par 2 every hole. Win the hole, pick the next spot.
              </p>
            </div>
            <ChevronRight className="h-6 w-6 text-muted-foreground" />
          </div>
        </Link>

        {/* Grid Game, Pro */}
        {isPro ? (
          <Link
            to="/games/grid-game"
            className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Grid3x3 className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-primary type-tag">2 PLAYERS · RAT/RANGE</p>
                <h2 className="type-card">Grid Game</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  RAT or RANGE. Call your square, don't get spelled out.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setProFeature("Grid Game")}
            className="w-full rounded-2xl border border-border bg-card p-5 shadow-sm text-left transition relative overflow-hidden"
          >
            <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-gold-bg border border-gold-border px-2 py-0.5">
              <Lock className="h-3 w-3 text-gold" />
              <span className="text-gold type-tag">Pro</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Grid3x3 className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-muted-foreground type-tag">2 PLAYERS · RAT/RANGE</p>
                <h2 className="type-card">Grid Game</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  RAT or RANGE. Call your square, don't get spelled out.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </button>
        )}

        {/* Fairway Game, Pro */}
        {isPro ? (
          <Link
            to="/games/fairway-game"
            className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Target className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-primary type-tag">SOLO · TRACKING</p>
                <h2 className="type-card">Fairway Game</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Pick two markers. Hit your fairway. Track your %.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setProFeature("Fairway Game")}
            className="w-full rounded-2xl border border-border bg-card p-5 shadow-sm text-left transition relative overflow-hidden"
          >
            <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-gold-bg border border-gold-border px-2 py-0.5">
              <Zap className="h-3 w-3 text-gold" />
              <span className="text-gold type-tag">Pro</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Target className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-muted-foreground type-tag">SOLO · TRACKING</p>
                <h2 className="type-card">Fairway Game</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Pick two markers. Hit your fairway. Track your %.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </button>
        )}

        {/* Random Practice, Pro (moved here from Home) */}
        {isPro ? (
          <Link
            to="/play"
            className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Shuffle className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-primary type-tag">SOLO OR 2 PLAYERS · ROULETTE</p>
                <h2 className="type-card">Random Practice</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Shot roulette: random club, shape, and distance.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setProFeature("Random Practice")}
            className="w-full rounded-2xl border border-border bg-card p-5 shadow-sm text-left transition relative overflow-hidden"
          >
            <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-gold-bg border border-gold-border px-2 py-0.5">
              <Zap className="h-3 w-3 text-gold" />
              <span className="text-gold type-tag">Pro</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Shuffle className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-muted-foreground type-tag">SOLO OR 2 PLAYERS · ROULETTE</p>
                <h2 className="type-card">Random Practice</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">
                  Shot roulette: random club, shape, and distance.
                </p>
              </div>
              <ChevronRight className="h-6 w-6 text-muted-foreground" />
            </div>
          </button>
        )}
      </div>

      <p className="mt-6 text-center text-muted-foreground type-label">More coming soon</p>

      <ProModal
        open={proFeature !== null}
        onClose={() => setProFeature(null)}
        reason={`${proFeature} is a Pro feature. Upgrade to unlock it and the full Range Rat experience.`}
      />
    </AppShell>
  );
}
