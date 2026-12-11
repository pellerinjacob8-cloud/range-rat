import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useCallback } from "react";
import { Check, ChevronRight, Flag, Ruler, RotateCcw, Star, Target, X, Zap, AlertCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { loadProfileName } from "@/lib/profile";
import { loadActiveMarker, clearActiveSession } from "@/lib/active-session";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { fetchHandicapHistory, fetchPlayableBag, fetchSessions, fetchYardages } from "@/lib/db";
import { buildEvents, fetchTestsAndCombine, weeklyStreak, type ActivityEvent, type StreakInfo } from "@/lib/activity";
import { WeekStrip } from "@/components/GolfCalendar";
import { StartSheet, type StartStep } from "@/components/StartSheet";
import { useUsual, type Usual } from "@/lib/usual";
import { loadFavoritesAsync, type Favorite } from "@/lib/favorites";
import { fetchTrainingAids } from "@/lib/trainingAids";
import { loadTestAttempts, syncTestAttempts, type TestAttempt } from "@/lib/tests";
import { queueInstallPrompt } from "@/lib/pwa";
import { weekKey } from "@/lib/freeTaste";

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

// One-time note for golfers who used the app before the Stats tab and the
// Start button (2026-12-10).
const MOVED_KEY = "range-rat:nav-moved-seen";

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
  const [startStep, setStartStep] = useState<StartStep | null>(null);
  const usual = useUsual();
  // Custom sessions (My Sessions) for the Your sessions card
  const [customSessions, setCustomSessions] = useState<Favorite[]>([]);
  useEffect(() => {
    loadFavoritesAsync()
      .then((all) => setCustomSessions(all.filter((f) => f.sessionInput === null)))
      .catch(() => {});
  }, []);
  const [movedSeen, setMovedSeen] = useState(() => {
    try { return localStorage.getItem(MOVED_KEY) === "1"; } catch { return true; }
  });
  const dismissMoved = () => {
    setMovedSeen(true);
    try { localStorage.setItem(MOVED_KEY, "1"); } catch {}
  };
  const [proReason, setProReason] = useState<string | null>(null);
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
      fetchSessions(),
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
        setHasHistory(sessions.length > 0);
        setHasActivity(all.length > 0);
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

  // Users who already did something real before the install pop-up existed
  // get it here. A saved bag alone doesn't count: everyone saves one in
  // onboarding, right after its own install step.
  useEffect(() => {
    if (hasHistory || setup?.yardages || lastTest) queueInstallPrompt();
  }, [hasHistory, setup?.yardages, lastTest]);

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
          What are we doing today?
        </h1>
      </section>

      {/* We moved things around: once, for golfers who were here before */}
      {statsStatus === "ready" && hasActivity && !movedSeen && (
        <div className="mt-4 relative rounded-[22px] border border-gold-border bg-gold-bg p-4 pr-10">
          <button type="button" onClick={dismissMoved} aria-label="Got it" className="absolute right-3 top-3 text-muted-foreground">
            <X className="h-4 w-4" />
          </button>
          <p className="text-[15px] font-bold">We moved things around</p>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
            Your handicap, rounds, streak and calendar now live in the new Stats tab. Profile is the circle at the top right. The Start button in the middle gets you practicing or logging a round.
          </p>
          <button type="button" onClick={dismissMoved} className="mt-2 text-[13px] font-bold text-primary">Got it</button>
        </div>
      )}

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

      {/* Two big choices, same as the Start button */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {([
          { step: "practice", title: "Practice", sub: "Range, green or a test", Icon: Target },
          { step: "play", title: "Play", sub: "Log a round you played", Icon: Flag },
        ] as const).map(({ step, title, sub, Icon }) => (
          <button
            key={step}
            type="button"
            onClick={() => setStartStep(step)}
            className="flex min-w-0 flex-col items-start rounded-[20px] bg-primary px-3.5 py-3 text-left shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] transition active:scale-[0.98]"
          >
            <span className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.18] bg-white/10">
                <Icon className="h-4 w-4 text-white" />
              </span>
              <span className="font-display text-[24px] leading-none text-white">{title}</span>
            </span>
            <span className="mt-1.5 w-full truncate text-[12.5px] leading-snug text-white/70">{sub}</span>
          </button>
        ))}
      </div>

      {statsStatus === "loading" && (
        <div className="mt-4 grid grid-cols-[2fr_3fr] gap-2.5">
          {[0, 1].map((i) => (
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

      {/* Your sessions: Last session on top, then the newest custom session (2 rows) */}
      {statsStatus === "ready" && (
        <YourSessionsCard usual={activeSession || !hasHistory ? null : usual} sessions={customSessions} />
      )}

      {/* First session card: hidden while a Resume card is showing */}
      {statsStatus === "ready" && !hasHistory && !activeSession && (
        <button
          onClick={() => navigate({ to: "/practice", search: { start: "quick" } })}
          className="mt-4 w-full rounded-[22px] border border-border bg-card p-4 flex items-center gap-3.5 text-left active:bg-muted transition-colors"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Target className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Get started</p>
            <p className="mt-0.5 text-[17px] font-semibold leading-tight">Start your first session</p>
            <p className="text-[13px] text-muted-foreground mt-0.5">One quick range session. Tap to start.</p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
        </button>
      )}

      {/* This week and the streak. The streak opens the calendar in Stats. */}
      {statsStatus === "ready" && hasActivity && (
        <div className="mt-4 grid grid-cols-[2fr_3fr] gap-2.5">
          <div className="rounded-[22px] border border-border bg-card p-3 text-center flex flex-col justify-center">
            <Eyebrow>This week</Eyebrow>
            <p className="mt-2 flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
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
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {streak.current === 1 ? "week" : "weeks"}
              </span>
            </p>
            <div className="mt-1.5">
              <WeekStrip events={events} size="xs" />
            </div>
          </Link>
        </div>
      )}

      {/* Finish your setup: after the first session, until bag, yardages and aids are all saved */}
      {statsStatus === "ready" && hasHistory && setup && !(setup.bag && setup.yardages && setup.aids) && (
        <SetupCard setup={setup} />
      )}

      {/* Yardages: the on-course quick view */}
      <Link
        to="/yardages"
        className="mt-4 flex items-center gap-3.5 rounded-[22px] border border-border bg-card p-3.5 transition active:bg-muted"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary text-primary-foreground">
          <Ruler className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[20px] leading-none">Yardages</span>
          <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">Your carries, ready for the course</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>

      {/* Upgrade nudge, free users only */}
      {!isPro && (
        <button
          type="button"
          onClick={() => setProReason("Upgrade to unlock test trends, Combine retakes, round stats, Pro games, and more.")}
          className="mt-5 w-full flex items-center gap-3 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5 text-left transition-opacity active:opacity-80"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold-bg border border-gold-border">
            <Zap className="h-4 w-4 text-gold" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold">Unlock Pro features</p>
            <p className="text-xs text-muted-foreground mt-0.5">Test trends, Combine retakes, round stats, and more. From $4.99/mo.</p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      )}

      <StartSheet open={startStep !== null} step={startStep ?? "root"} onClose={() => setStartStep(null)} />

      <ProModal
        open={proReason !== null}
        onClose={() => setProReason(null)}
        reason={proReason ?? undefined}
      />
    </AppShell>
  );
}

// ─── Your sessions ───────────────────────────────────────────────────────────

// Small Home card, two rows at most: the last session started (one tap to run
// it again), then the newest custom session (the next newest when the last
// session is that one), and See all. With no Last session row (a session is in
// progress), the two newest custom sessions. Shows only when there is something to start.
function YourSessionsCard({ usual, sessions }: { usual: Usual | null; sessions: Favorite[] }) {
  const navigate = useNavigate();
  const recent = sessions
    .filter((f) => /^custom-[\w-]{1,40}$/.test(f.id) && !(usual?.kind === "favorite" && usual.id === f.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, usual ? 1 : 2);
  if (!usual && recent.length === 0) return null;
  const startBtn = "shrink-0 rounded-[10px] bg-primary px-3.5 py-[7px] text-[12px] font-bold uppercase tracking-[0.06em] text-primary-foreground active:opacity-80";

  return (
    <div className="mt-4 rounded-[22px] border border-border bg-card overflow-hidden">
      <div className="flex items-baseline justify-between px-4 pt-3.5 pb-2">
        <p className="text-[15px] font-bold">Your sessions</p>
        {sessions.length > 0 && (
          <Link
            to="/practice"
            search={{ open: "sessions" }}
            className="text-[12.5px] font-semibold text-primary active:opacity-70"
          >
            See all
          </Link>
        )}
      </div>
      {usual && (
        <div className="flex items-center gap-3 px-4 py-2.5 border-t border-border">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary/10">
            <RotateCcw className="h-4 w-4 text-primary" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Last session</p>
            <p className="text-[14px] font-semibold leading-snug truncate">{usual.label}</p>
          </div>
          <button type="button" onClick={() => navigate({ to: "/practice", search: { usual: true } })} className={startBtn}>
            Start
          </button>
        </div>
      )}
      {recent.map((fav) => {
        const balls = fav.session.reduce((n, d) => n + d.balls, 0);
        return (
          <div key={fav.id} className="flex items-center gap-3 px-4 py-2.5 border-t border-border">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary/10">
              <Star className="h-4 w-4 text-primary" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold leading-snug truncate">{fav.name}</p>
              <p className="text-[12.5px] text-muted-foreground tabular-nums">{balls} balls</p>
            </div>
            <button type="button" onClick={() => navigate({ to: "/practice", search: { run: fav.id } })} className={startBtn}>
              Start
            </button>
          </div>
        );
      })}
    </div>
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
