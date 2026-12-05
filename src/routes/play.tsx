import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronRight, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { RANDOM_MAX_YARDS, RANDOM_MIN_YARDS, RANDOM_PRESETS, loadPlayRange, savePlayRange } from "@/lib/randomTargets";
import { AppShell } from "@/components/AppShell";
import { ProGate } from "@/components/ProGate";

export const Route = createFileRoute("/play")({
  head: () => ({
    meta: [
      { title: "Range Rat: Random Practice" },
      {
        name: "description",
        content:
          "Random clubs, shapes, and distances. Practice every shot like it counts, solo or head to head.",
      },
      { property: "og:title", content: "Range Rat: Random Practice" },
      {
        property: "og:description",
        content: "Random shot generator for solo practice or two-player games.",
      },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  const { pathname } = useLocation();
  if (pathname !== "/play") return <ProGate feature="Random Practice"><Outlet /></ProGate>;

  return (
    <ProGate feature="Random Practice">
    <AppShell showBack>
      <div className="pt-2">
        <h1 className="font-display text-3xl">Random Practice</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Random shots, real commitment. Pick a mode.
        </p>
      </div>

      <RangePicker />

      <div className="mt-6 space-y-4">
        <ModeCard
          to="/play/solo"
          title="Solo"
          subtitle="Random shot every time. Track your make percentage."
          Icon={User}
        />
        <ModeCard
          to="/play/game"
          title="Game Mode"
          subtitle="Two players, same shot. First to the target score wins."
          Icon={Users}
        />
      </div>
    </AppShell>
    </ProGate>
  );
}

interface ModeCardProps {
  to: "/play/solo" | "/play/game";
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}

function ModeCard({ to, title, subtitle, Icon }: ModeCardProps) {
  return (
    <Link
      to={to}
      className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition active:scale-[0.99]"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Icon className="h-7 w-7" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-display text-2xl leading-none">{title}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground line-clamp-2">{subtitle}</p>
        </div>
        <ChevronRight className="h-6 w-6 text-muted-foreground" />
      </div>
    </Link>
  );
}

// Yardage range for Random Practice: every club (the original mode), a preset,
// or a typed range. Kept on the device for the next session.
function RangePicker() {
  const [range, setRange] = useState(loadPlayRange);
  const preset = range ? RANDOM_PRESETS.find((p) => p.min === range.min && p.max === range.max) : undefined;
  const [custom, setCustom] = useState(!!range && !preset);
  const choose = (r: { min: number; max: number } | null, isCustom = false) => {
    setRange(r);
    setCustom(isCustom);
    savePlayRange(r);
  };
  const chip = (active: boolean) => cn(
    "h-10 rounded-full border px-2 text-[13.5px] font-bold tabular-nums transition-colors",
    active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card active:bg-muted",
  );
  return (
    <div className="mt-6">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Yardage range</p>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button type="button" onClick={() => choose(null)} aria-pressed={!range} className={chip(!range)}>Every club</button>
        {RANDOM_PRESETS.map((p) => (
          <button key={`${p.min}-${p.max}`} type="button" onClick={() => choose(p)} aria-pressed={!custom && preset === p} className={chip(!custom && preset === p)}>
            {p.min} to {p.max}
          </button>
        ))}
        <button
          type="button"
          onClick={() => choose(range ?? { min: 100, max: 150 }, true)}
          aria-pressed={custom}
          className={cn(chip(custom), "col-span-3")}
        >
          Custom
        </button>
      </div>
      {custom && range && (
        <div className="mt-2.5 flex items-center justify-center gap-2">
          <YardsBox label="Shortest" value={range.min} onCommit={(n) => choose({ min: Math.min(n, range.max - 1), max: range.max }, true)} />
          <span className="text-[15px] font-bold text-muted-foreground">to</span>
          <YardsBox label="Longest" value={range.max} onCommit={(n) => choose({ min: range.min, max: Math.max(n, range.min + 1) }, true)} />
          <span className="text-[15px] font-bold text-muted-foreground">yds</span>
        </div>
      )}
      <p className="mt-2 text-[13px] text-muted-foreground">
        {range
          ? `Every shot is a new yardage from ${range.min} to ${range.max}, with the club that fits it.`
          : "Any club in your bag, any distance it hits."}
      </p>
    </div>
  );
}

function YardsBox({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isFinite(n)) onCommit(Math.max(RANDOM_MIN_YARDS, Math.min(RANDOM_MAX_YARDS, n)));
    else setText(String(value));
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={`${label} yards`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="h-12 w-[5rem] rounded-[12px] border border-border bg-background text-center font-stats text-[26px] tabular-nums outline-none focus:border-primary"
    />
  );
}
