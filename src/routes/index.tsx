import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useCallback } from "react";
import { Check, ChevronRight, Crosshair, Flag, Ruler, Flame, RotateCcw, Shuffle, Target, Trophy, X, Zap, AlertCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { loadProfileName } from "@/lib/profile";
import { loadActiveMarker, clearActiveSession } from "@/lib/active-session";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { fetchPlayableBag, fetchSessions, fetchYardages } from "@/lib/db";
import { fetchTrainingAids } from "@/lib/trainingAids";
import { loadCombineAttempts } from "@/lib/combine";
import { loadTestAttempts, testDef } from "@/lib/tests";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Range Rat: Practice & Games" },
      {
        name: "description",
        content:
          "A bold practice companion for the driving range. Generate drill sessions and play simple range games.",
      },
      { property: "og:title", content: "Range Rat: Practice & Games" },
      {
        property: "og:description",
        content: "Generate range drills and play games like Closest to Pin.",
      },
    ],
  }),
  component: Home,
});

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Most recent Sunday at local midnight, used to scope the "This week" stat.
function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - x.getDay());
  return x;
}

function calcStreak(sessions: { completedAt: string }[]): number {
  const dates = new Set(sessions.map(s => dayKey(new Date(s.completedAt))));
  if (dates.size === 0) return 0;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (!dates.has(dayKey(start))) start.setDate(start.getDate() - 1);
  let streak = 0;
  const cur = new Date(start);
  while (dates.has(dayKey(cur))) { streak++; cur.setDate(cur.getDate() - 1); }
  return streak;
}

function StatNum({ value, size }: { value: number; size: number }) {
  return (
    <span
      className="font-stats leading-none tabular-nums text-primary"
      style={{ fontSize: size }}
    >
      {value.toLocaleString()}
    </span>
  );
}

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`text-[12px] font-bold uppercase tracking-[0.18em] text-muted-foreground ${className ?? ""}`}>
      {children}
    </p>
  );
}

function Home() {
  const navigate = useNavigate();
  const name = loadProfileName();
  const [activeSession, setActiveSession] = useState(() => loadActiveMarker());
  const { isPro } = useAuth();
  // This device's copy only; the Combine lobby checks the database before a retake
  const [freeCombineLeft] = useState(() => loadCombineAttempts().length === 0);
  const [proReason, setProReason] = useState<string | null>(null);
  const [lastTest] = useState(() => { const all = loadTestAttempts(); return all[all.length - 1] ?? null; });
  const [stats, setStats] = useState({ sessions: 0, balls: 0, streak: 0 });
  const [hasHistory, setHasHistory] = useState(false);
  const [statsStatus, setStatsStatus] = useState<"loading" | "ready" | "error">("loading");

  const loadStats = useCallback(() => {
    setStatsStatus("loading");
    fetchSessions()
      .then((sessions) => {
        const streak = calcStreak(sessions);
        const weekStart = startOfWeek(new Date());
        // Home is a "this week" snapshot; profile holds the all-time totals.
        const weekSessions = sessions.filter((s) => new Date(s.completedAt) >= weekStart);
        const thisWeek = weekSessions.length;
        const weekBalls = weekSessions.reduce((sum, s) => sum + s.totalBalls, 0);
        setStats({ sessions: thisWeek, balls: weekBalls, streak });
        setHasHistory(sessions.length > 0);
        setStatsStatus("ready");
      })
      .catch(() => setStatsStatus("error"));
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);

  // Finish your setup: which of bag, yardages and training aids are saved.
  // null until all three load; a failed load just hides the card.
  const [setup, setSetup] = useState<{ bag: boolean; yardages: boolean; aids: boolean } | null>(null);
  useEffect(() => {
    Promise.all([fetchPlayableBag(), fetchYardages(), fetchTrainingAids()])
      .then(([bag, yardages, aids]) => setSetup({
        bag: bag.length > 0,
        yardages: Object.values(yardages).some((y) => y.halfSwing != null || y.threeQuarterSwing != null || y.fullSwing != null),
        aids: aids.length > 0,
      }))
      .catch(() => {});
  }, []);

  const dismissResume = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearActiveSession();
    setActiveSession(null);
  };

  return (
    <AppShell>
      {/* Greeting */}
      <section className="pt-6 pb-2">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
          {name ? `Hey, ${name}.` : "Hey."}
        </p>
        <h1 className="mt-2 font-display text-[44px] leading-[0.98] tracking-[-0.01em] font-normal">
          Make every bucket count.
        </h1>
      </section>

      {/* Resume card, only shown when there's a saved in-progress session */}
      {activeSession && (
        <div className="mt-4 relative">
          <button
            onClick={() => navigate({ to: activeSession.route as "/" })}
            className="w-full rounded-[22px] bg-primary p-4 shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] flex items-center gap-3.5 text-left active:opacity-90 transition-opacity"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 border border-white/[0.18]">
              <RotateCcw className="h-5 w-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-white/70">
                RESUME
              </p>
              <p className="mt-0.5 text-[17px] font-semibold text-white leading-tight truncate">
                {activeSession.label}
              </p>
              <p className="text-[13px] text-white/60 mt-0.5">{activeSession.subtitle}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-white/70 shrink-0" />
          </button>
          {/* Dismiss button */}
          <button
            onClick={dismissResume}
            aria-label="Dismiss session"
            className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-foreground text-background flex items-center justify-center shadow-sm"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Quick stats: loading skeleton, error+retry, first-session CTA, or strip */}
      {statsStatus === "loading" && (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-[22px] border border-border bg-card p-3 h-[92px] animate-pulse" />
          ))}
        </div>
      )}

      {statsStatus === "error" && (
        <div className="mt-4 rounded-[22px] border border-border bg-card p-4 flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10">
            <AlertCircle className="h-5 w-5 text-destructive" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-semibold">Couldn't load your stats</p>
            <p className="text-[12px] text-muted-foreground mt-0.5">Your data is safe. Check your connection.</p>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="shrink-0 rounded-[10px] bg-primary px-3.5 py-[7px] text-[12px] font-bold text-primary-foreground uppercase tracking-[0.06em]"
          >
            Retry
          </button>
        </div>
      )}

      {/* First session card: hidden while a Resume card is showing */}
      {statsStatus === "ready" && !hasHistory && !activeSession && (
        <button
          onClick={() => navigate({ to: "/practice", search: { start: "quick" } })}
          className="mt-4 w-full rounded-[22px] bg-primary p-4 shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] flex items-center gap-3.5 text-left active:opacity-90 transition-opacity"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 border border-white/[0.18]">
            <Target className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-white/70">Get started</p>
            <p className="mt-0.5 text-[17px] font-semibold text-white leading-tight">Start your first session</p>
            <p className="text-[13px] text-white/60 mt-0.5">One quick range session. Tap to start.</p>
          </div>
          <ChevronRight className="h-5 w-5 text-white/70 shrink-0" />
        </button>
      )}

      {statsStatus === "ready" && hasHistory && (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[
            { eyebrow: "Sessions", value: stats.sessions, sub: "this week" },
            { eyebrow: "Balls", value: stats.balls, sub: "this week" },
            { eyebrow: "Streak", value: stats.streak, sub: "days" },
          ].map(({ eyebrow, value, sub }) => (
            <div
              key={eyebrow}
              className="rounded-[22px] border border-border bg-card p-3 text-center"
            >
              <Eyebrow>{eyebrow}</Eyebrow>
              <div className="mt-1">
                <StatNum value={value} size={32} />
              </div>
              <p className="mt-0.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {sub}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Finish your setup: after the first session, until bag, yardages and aids are all saved */}
      {statsStatus === "ready" && hasHistory && setup && !(setup.bag && setup.yardages && setup.aids) && (
        <SetupCard setup={setup} />
      )}

      {/* Train section */}
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Train
      </p>
      <div className="mt-3 space-y-2.5">
        <NavCard to="/round-warmup" title="Round Warm Up" subtitle="A timed pre-round checklist." Icon={Flame} />
        <NavCard to="/practice" title="Practice" subtitle="A simple range session built from your bag." Icon={Target} />
      </div>

      {/* Test section: consistency tests get their own spot */}
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Test
      </p>
      <Link
        to="/tests"
        className="mt-3 block rounded-[22px] bg-primary p-4 shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] transition active:scale-[0.99]"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 border border-white/[0.18]">
            <Crosshair className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display text-[24px] leading-none text-white">Consistency Tests</h2>
            <p className="mt-1 text-[14px] text-white/70 leading-snug">
              {lastTest
                ? `Last: ${lastTest.hits}/${lastTest.total} on the ${testDef(lastTest.testId).name}. Beat it.`
                : "Score your dispersion and distance control. Same test every time."}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 text-white/70 shrink-0" />
        </div>
      </Link>

      {/* Games section */}
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Games
      </p>
      <div className="mt-3 space-y-2.5">
        <NavCard to="/games" title="Range Games" subtitle="Friendly bets and bragging rights." Icon={Flag} />
        <ProNavCard isPro={isPro} onLock={() => setProReason("Random Practice is a Pro feature. Upgrade to unlock it and the full Range Rat experience.")} to="/play" title="Random Practice" subtitle="Shot roulette: random club, shape, and distance." Icon={Shuffle} />
      </div>

      {/* Track section */}
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Track
      </p>
      <div className="mt-3 space-y-2.5">
        {/* Free accounts get one Combine; the card stays locked after that */}
        <NavCard to="/yardages" title="Yardages" subtitle="Your carry distances at a glance, ready for the course." Icon={Ruler} />
        <ProNavCard isPro={isPro || freeCombineLeft} onLock={() => setProReason("Range Rat Combine is a Pro feature. Upgrade to benchmark your game and track progress over time.")} to="/combine" title="Range Rat Combine" subtitle={!isPro && freeCombineLeft ? "33-shot benchmark. Your first one is free." : "33-shot benchmark. Track your progress across wedges, irons, and driver."} Icon={Trophy} />
      </div>

      {/* Upgrade nudge, free users only */}
      {!isPro && (
        <button
          type="button"
          onClick={() => setProReason("Upgrade to unlock Random Practice, the Combine, round stats, Pro games, and more.")}
          className="mt-5 w-full flex items-center gap-3 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5 text-left transition-opacity active:opacity-80"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-bg border border-gold-border">
            <Zap className="h-4 w-4 text-gold" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold">Unlock Pro features</p>
            <p className="text-xs text-muted-foreground mt-0.5">Combine, round stats, Pro games, and more. From $4.99/mo.</p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      )}

      <ProModal
        open={proReason !== null}
        onClose={() => setProReason(null)}
        reason={proReason ?? undefined}
      />
    </AppShell>
  );
}

interface NavCardProps {
  to: string;
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}

function NavCard({ to, title, subtitle, Icon }: NavCardProps) {
  return (
    <Link
      to={to as "/practice" | "/games" | "/play" | "/round-warmup" | "/profile" | "/yardages"}
      className="group block rounded-[22px] border border-border bg-card p-3.5 flex items-center gap-3.5 transition active:scale-[0.99]"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <h2 className="font-display text-[22px] leading-none">{title}</h2>
        <p className="mt-1 text-[15px] text-muted-foreground line-clamp-2">{subtitle}</p>
      </div>
      <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
    </Link>
  );
}

function ProNavCard({ to, title, subtitle, Icon, isPro, onLock }: NavCardProps & { isPro: boolean; onLock: () => void }) {
  if (isPro) return <NavCard to={to} title={title} subtitle={subtitle} Icon={Icon} />;
  return (
    <button
      type="button"
      onClick={onLock}
      className="w-full rounded-[22px] border border-border bg-card p-3.5 flex items-center gap-3.5 text-left active:scale-[0.99] transition relative"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <h2 className="font-display text-[22px] leading-none">{title}</h2>
        <p className="mt-1 text-[15px] text-muted-foreground line-clamp-2">{subtitle}</p>
      </div>
      <div className="flex items-center gap-1 rounded-full bg-gold-bg border border-gold-border px-2 py-0.5 shrink-0">
        <Zap className="h-3 w-3 text-gold" />
        <span className="text-[10px] font-bold text-gold uppercase tracking-wide">Pro</span>
      </div>
    </button>
  );
}

// ─── Finish your setup ───────────────────────────────────────────────────────

function SetupCard({ setup }: { setup: { bag: boolean; yardages: boolean; aids: boolean } }) {
  const navigate = useNavigate();
  const items = [
    { key: "bag", done: setup.bag, label: "Your bag", why: "Sessions use the clubs you carry", go: () => navigate({ to: "/profile", search: { view: "bag" } }) },
    { key: "yardages", done: setup.yardages, label: "Club yardages", why: "Sharper wedge targets in practice", go: () => navigate({ to: "/profile", search: { view: "yardage" } }) },
    { key: "aids", done: setup.aids, label: "Training aids", why: "Add them to your sessions", go: () => navigate({ to: "/profile", search: { view: "bag" }, hash: "training-aids" }) },
  ];
  const doneCount = items.filter((i) => i.done).length;

  return (
    <div className="mt-4 rounded-[22px] border border-border bg-card overflow-hidden">
      <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2">
        <p className="text-[15px] font-bold">Finish your setup</p>
        <p className="text-[12.5px] font-semibold text-muted-foreground tabular-nums">{doneCount} of {items.length} done</p>
      </div>
      {items.map((i) =>
        i.done ? (
          <div key={i.key} className="flex items-center gap-3 px-4 py-2.5 border-t border-border">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="h-3.5 w-3.5" />
            </span>
            <p className="text-[14px] font-semibold text-muted-foreground line-through decoration-muted-foreground/40">{i.label}</p>
          </div>
        ) : (
          <button
            key={i.key}
            type="button"
            onClick={i.go}
            className="flex w-full items-center gap-3 px-4 py-2.5 border-t border-border text-left active:bg-muted transition-colors"
          >
            <span className="h-6 w-6 shrink-0 rounded-full border-2 border-border" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold">{i.label}</p>
              <p className="text-[12.5px] text-muted-foreground">{i.why}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        ),
      )}
    </div>
  );
}
