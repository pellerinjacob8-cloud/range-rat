import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronRight, CircleDot, Flag, Grid3x3, Lock, Shuffle, Target } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { CARD_SUB, CARD_SURFACE, IconTile, SOFT_TILE } from "@/components/NavCard";
import { cn } from "@/lib/utils";

// Same calm row as the Test tab and Practice cards: small soft tile, small
// title, one gray line. Locked Pro games show a gold Pro pill and open the
// Pro modal instead of the game.
const GAMES = [
  { title: "Closest to Pin", Icon: Flag, who: "2 players", sub: "First to the target score wins", to: "/games/closest-to-pin", pro: false },
  { title: "Up and Down", Icon: CircleDot, who: "2 to 4 players", sub: "Par 2 chipping, winner picks the spot", to: "/chipping", search: { play: "updown" }, pro: false },
  { title: "Grid Game", Icon: Grid3x3, who: "2 players", sub: "Call your square, don't get spelled out", to: "/games/grid-game", pro: true },
  { title: "Fairway Game", Icon: Target, who: "Solo or 2 players", sub: "Pick two markers, track your fairway %", to: "/games/fairway-game", pro: true },
  { title: "Random Practice", Icon: Shuffle, who: "Solo or 2 players", sub: "Random club, shape and distance", to: "/play", pro: true },
] as { title: string; Icon: React.ComponentType<{ className?: string }>; who: string; sub: string; to: string; search?: Record<string, unknown>; pro: boolean }[];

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
      <div className="pt-2 pb-2">
        <p className="text-muted-foreground type-label">Compete</p>
        <h1 className="mt-1.5 type-title">Games</h1>
        <p className={cn("mt-2", CARD_SUB)}>Friendly bets and bragging rights.</p>
      </div>

      <div className="mt-5 space-y-2.5">
        {GAMES.map((g) => {
          const locked = g.pro && !isPro;
          const body = (
            <>
              <IconTile Icon={g.Icon} size="sm" className={locked ? "bg-muted text-muted-foreground" : SOFT_TILE} />
              <span className="min-w-0 flex-1">
                <span className="block type-card-sm">{g.title}</span>
                <span className={cn("mt-0.5 block truncate", CARD_SUB)}>{g.who} · {g.sub}</span>
              </span>
              {locked ? (
                <span className="flex shrink-0 items-center gap-1 rounded-full border border-gold-border bg-gold-bg px-2 py-0.5">
                  <Lock className="h-3 w-3 text-gold" />
                  <span className="text-gold type-tag">Pro</span>
                </span>
              ) : (
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              )}
            </>
          );
          const cls = cn(CARD_SURFACE, "flex w-full min-h-[68px] items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted");
          return locked ? (
            <button key={g.title} type="button" onClick={() => setProFeature(g.title)} className={cls}>{body}</button>
          ) : (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <Link key={g.title} to={g.to as any} search={g.search as any} className={cls}>{body}</Link>
          );
        })}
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
