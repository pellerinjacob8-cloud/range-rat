import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useCallback } from "react";
import { ChevronRight, Flag, Ruler, RotateCcw, Target, X, Zap, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARD_SUB, CARD_SURFACE, IconTile, NavCard, SOFT_TILE } from "@/components/NavCard";
import { AppShell } from "@/components/AppShell";
import { TourOffer } from "@/components/Tour";
import { loadProfileName } from "@/lib/profile";
import { loadActiveMarker, clearActiveSession, holdsPractice } from "@/lib/active-session";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { fetchHandicapHistory, fetchSessionsLight } from "@/lib/db";
import { buildEvents, fetchTestsAndCombine, weeklyStreak, type ActivityEvent, type StreakInfo } from "@/lib/activity";
import { WeekStrip } from "@/components/GolfCalendar";
import { StartSheet, type StartStep } from "@/components/StartSheet";
import { SetupChecklist, useSetupStatus } from "@/components/SetupChecklist";
import { loadFavoritesAsync, type Favorite } from "@/lib/favorites";
import { loadTestAttempts, syncTestAttempts, type TestAttempt } from "@/lib/tests";
import { queueInstallPrompt } from "@/lib/pwa";
import { canRunAgain, usedForYouThisWeek, weekKey } from "@/lib/freeTaste";
import { loadLastSession, type LastSession } from "@/lib/lastSession";
import { MONTHLY_PRICE } from "@/lib/pricing";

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
    <p className={`text-muted-foreground type-label ${className ?? ""}`}>
      {children}
    </p>
  );
}

function Home() {
  const navigate = useNavigate();
  const name = loadProfileName();
  const [activeSession, setActiveSession] = useState(() => loadActiveMarker());
  const { isPro, user } = useAuth();
  const [startStep, setStartStep] = useState<StartStep | null>(null);
  // Saved sessions for the Run it again row. null until loaded, so the row
  // doesn't show one session and then swap to another.
  const [savedSessions, setSavedSessions] = useState<Favorite[] | null>(null);
  const [forYouUsed, setForYouUsed] = useState(false);
  useEffect(() => {
    loadFavoritesAsync()
      .then(setSavedSessions)
      .catch(() => setSavedSessions([]));
  }, []);
  const [proOpen, setProOpen] = useState(false);
  // Last finished test: this device's copy first, then the database copy
  const latest = (all: TestAttempt[]) => all[all.length - 1] ?? null;
  const [lastTest, setLastTest] = useState<TestAttempt | null>(() => latest(loadTestAttempts()));
  useEffect(() => { syncTestAttempts().then((all) => setLastTest(latest(all))); }, []);
  const [stats, setStats] = useState({ sessions: 0, balls: 0 });
  // Weekly streak: sessions, tests, Combines and logged rounds all count
  const [streak, setStreak] = useState<StreakInfo>({ current: 0, best: 0, thisWeekDone: false });
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  // hasHistory: a finished practice session. hasActivity: anything that counts
  // toward the streak (sessions, tests, Combines, rounds), which shows the stats row.
  const [hasHistory, setHasHistory] = useState(false);
  const [hasActivity, setHasActivity] = useState(false);
  const [statsStatus, setStatsStatus] = useState<"loading" | "ready" | "error">("loading");

  const loadStats = useCallback(() => {
    setStatsStatus("loading");
    Promise.all([
      fetchSessionsLight(),
      fetchHandicapHistory().catch(() => []),
      fetchTestsAndCombine().catch(() => ({ tests: [], combine: [], customTests: [] })),
    ])
      .then(([sessions, rounds, { tests, combine, customTests }]) => {
        const all = buildEvents({ sessions, tests, combine, rounds, customTests });
        setStreak(weeklyStreak(all));
        setEvents(all);
        // Home is a "this week" snapshot; profile holds the all-time totals.
        // Same Monday to Sunday (Eastern) week as the streak and the emails.
        const thisWeekKey = weekKey();
        const weekSessions = sessions.filter((s) => weekKey(s.completedAt) === thisWeekKey);
        const thisWeek = weekSessions.length;
        const weekBalls = weekSessions.reduce((sum, s) => sum + s.totalBalls, 0);
        setStats({ sessions: thisWeek, balls: weekBalls });
        setForYouUsed(usedForYouThisWeek(sessions));
        setHasHistory(sessions.length > 0);
        setHasActivity(all.length > 0);
        setStatsStatus("ready");
      })
      .catch(() => setStatsStatus("error"));
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);

  // The last range run on this phone, unless it's locked for this golfer now
  const kept = loadLastSession(user?.id);
  const lastRun = kept && canRunAgain(kept, isPro, isPro || !forYouUsed) ? kept : null;

  // Bag, yardages and handicap for the Get started list
  const setup = useSetupStatus();

  // Users who already did something real before the install pop-up existed
  // get it here. A saved bag alone doesn't count.
  useEffect(() => {
    if (hasHistory || setup?.yardages || lastTest) queueInstallPrompt();
  }, [hasHistory, setup?.yardages, lastTest]);

  const dismissResume = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Balls may have been hit: open the session on its End pop up (save, discard or keep going)
    if (holdsPractice(activeSession)) {
      navigate({ to: "/practice", search: { end: true } });
      return;
    }
    clearActiveSession();
    setActiveSession(null);
  };

  return (
    <AppShell>
      {/* Greeting */}
      <section className="pt-6 pb-2">
        <p className="text-muted-foreground type-label">
          {name ? `Hey, ${name}.` : "Hey."}
        </p>
        <h1 className="mt-2 type-title">
          What are we doing today?
        </h1>
      </section>

      {/* One gap between every card, so nothing sets its own top margin */}
      <div className="mt-4 flex flex-col gap-3">
        {/* Resume card, only shown when there's a saved in-progress session */}
        {activeSession && (
          <div className="relative">
            <button
              onClick={() => navigate({ to: activeSession.route as "/" })}
              className="w-full rounded-[22px] bg-primary p-4 shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] flex items-center gap-3.5 text-left active:opacity-90 transition-opacity"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white/10 border border-white/[0.18]">
                <RotateCcw className="h-5 w-5 text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white/70 type-label">
                  RESUME
                </p>
                <p className="mt-0.5 type-card text-white truncate">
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

        {/* Show me around: offered once, then only for new features */}
        <TourOffer />

        {/* Two big choices, the same cards as the Start button's menu. The tag on
            Play goes away when on-course tracking launches. */}
        <div className="grid grid-cols-2 gap-3">
          {([
            { step: "practice", title: "Practice", sub: "Work on your game", Icon: Target, tag: null },
            { step: "play", title: "Play", sub: "Log a round", Icon: Flag, tag: "Tracking soon" },
          ] as const).map(({ step, title, sub, Icon, tag }) => (
            <div key={step} className="relative">
              <NavCard layout="stack" className="h-full w-full" Icon={Icon} title={title} sub={sub} onClick={() => setStartStep(step)} />
              {tag && (
                <span className="pointer-events-none absolute -top-2 right-4 rounded-full border border-border bg-background px-2 py-0.5 text-primary type-tag">
                  {tag}
                </span>
              )}
            </div>
          ))}
        </div>

        {statsStatus === "loading" && (
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            {[0, 1].map((i) => (
              <div key={i} className="rounded-[22px] border border-border bg-card p-3 h-[92px] animate-pulse" />
            ))}
          </div>
        )}

        {statsStatus === "error" && (
          <div className="rounded-[22px] border border-border bg-card p-4 flex items-center gap-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-destructive/10">
              <AlertCircle className="h-4 w-4 text-destructive" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="type-card-sm">Couldn't load your stats</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Your data is safe. Check your connection.</p>
            </div>
            <button
              type="button"
              onClick={loadStats}
              className="shrink-0 rounded-[10px] bg-primary px-3.5 py-[7px] text-primary-foreground type-chip"
            >
              Retry
            </button>
          </div>
        )}

        {/* The newest session, one tap away */}
        {statsStatus === "ready" && savedSessions && <RunAgainRow saved={savedSessions} last={lastRun} />}

        {/* First session card: hidden while a Resume card is showing */}
        {statsStatus === "ready" && !hasHistory && !activeSession && (
          <button
            onClick={() => navigate({ to: "/practice", search: { start: "quick" } })}
            className="w-full rounded-[22px] border border-border bg-card p-4 flex items-center gap-3.5 text-left active:bg-muted transition-colors"
          >
            <IconTile Icon={Target} size="lg" />
            <div className="flex-1 min-w-0">
              <p className="text-muted-foreground type-label">Get started</p>
              <p className="mt-0.5 type-card">Start your first session</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">One quick range session. Tap to start.</p>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
          </button>
        )}

        {/* This week and the streak. The streak opens the calendar in Stats. */}
        {statsStatus === "ready" && hasActivity && (
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            <div className="rounded-[22px] border border-border bg-card p-3 text-center flex flex-col justify-center">
              <Eyebrow>This week</Eyebrow>
              <p className="mt-2 flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-1 text-muted-foreground type-label">
                <span className="whitespace-nowrap">
                  <StatNum value={stats.sessions} size={26} /> {stats.sessions === 1 ? "session" : "sessions"}
                </span>
                <span aria-hidden>·</span>
                <span className="whitespace-nowrap">
                  <StatNum value={stats.balls} size={26} /> {stats.balls === 1 ? "ball" : "balls"}
                </span>
              </p>
            </div>
            <Link
              to="/stats"
              search={{ tab: "calendar" }}
              aria-label={`${streak.current} week streak. Open calendar in Stats`}
              className="relative rounded-[22px] border border-border bg-card p-3 text-center active:bg-muted transition-colors"
            >
              <ChevronRight className="absolute right-3 top-3.5 h-3 w-3 text-muted-foreground/60" aria-hidden />
              <Eyebrow>Streak</Eyebrow>
              <p className="mt-1 flex items-baseline justify-center gap-1.5">
                <StatNum value={streak.current} size={32} />
                <span className="text-muted-foreground type-label">
                  {streak.current === 1 ? "week" : "weeks"}
                </span>
              </p>
              <div className="mt-1.5">
                <WeekStrip events={events} size="xs" />
              </div>
            </Link>
          </div>
        )}

        {/* Get started: closed until the first session is done, then open */}
        {statsStatus === "ready" && (
          <SetupChecklist status={setup} hasSession={hasHistory} defaultOpen={hasHistory} />
        )}

        {/* Yardages: the on-course quick view */}
        <Link
          to="/yardages"
          className={cn(CARD_SURFACE, "flex min-h-[68px] items-center gap-3 px-4 py-3 transition-colors active:bg-muted")}
        >
          <IconTile Icon={Ruler} size="sm" className={SOFT_TILE} />
          <span className="min-w-0 flex-1">
            <span className="block type-card-sm">Yardages</span>
            <span className={cn("mt-0.5 block truncate", CARD_SUB)}>Your carries, ready for the course</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>

        {/* Upgrade nudge, free users only */}
        {!isPro && (
          <button
            type="button"
            onClick={() => setProOpen(true)}
            className="w-full flex items-center gap-3 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5 text-left transition-opacity active:opacity-80"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-gold-bg border border-gold-border">
              <Zap className="h-4 w-4 text-gold" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="type-card-sm">Unlock Pro features</p>
              <p className="text-[13px] text-muted-foreground mt-0.5">Test trends, round stat charts, unlimited saved sessions, and more. From {MONTHLY_PRICE}/mo.</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          </button>
        )}
      </div>

      <StartSheet open={startStep !== null} step={startStep ?? "root"} onClose={() => setStartStep(null)} />

      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
      />
    </AppShell>
  );
}

// ─── Run it again ────────────────────────────────────────────────────────────

// "today", "yesterday", "3 days ago", then "Dec 20", in the phone's own time zone
function agoLabel(at: string | number): string {
  const d = new Date(at);
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(new Date()) - midnight(d)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// One slim row: the newest session, saved or just run. A run of a saved
// session starts the saved copy, so its Last and Best keep counting.
function RunAgainRow({ saved, last }: { saved: Favorite[]; last: LastSession | null }) {
  const time = (at?: string | number) => (at ? new Date(at).getTime() : 0);
  const newest = saved
    .filter((f) => /^(custom|fav)-[\w-]{1,40}$/.test(f.id))
    .sort((a, b) => time(b.createdAt) - time(a.createdAt))[0];
  const ranLast = last && (!newest || time(last.at) >= time(newest.createdAt)) ? last : null;
  const fav = ranLast ? saved.find((f) => f.id === ranLast.sourceId) : newest;
  const name = fav?.name ?? ranLast?.label;
  if (!name) return null;
  const balls = (fav?.session ?? ranLast?.blocks ?? []).reduce((n, b) => n + b.balls, 0);
  const when = ranLast ? ranLast.at && agoLabel(ranLast.at) : fav && `saved ${agoLabel(fav.createdAt)}`;

  return (
    <div className={cn(CARD_SURFACE, "flex min-h-[68px] items-center gap-3 px-4 py-3")}>
      <div className="min-w-0 flex-1">
        <Eyebrow>Run it again</Eyebrow>
        <p className="mt-1 truncate type-item">{name}</p>
        <p className={cn("mt-0.5 truncate tabular-nums", CARD_SUB)}>
          {balls} balls{when ? ` · ${when}` : ""}
        </p>
      </div>
      <Link
        to="/practice"
        search={fav ? { run: fav.id } : { last: true }}
        aria-label={`Start ${name}`}
        className="shrink-0 rounded-full bg-primary px-4 py-2 text-primary-foreground type-chip"
      >
        Start
      </Link>
    </div>
  );
}
