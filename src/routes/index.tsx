import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useCallback } from "react";
import { ArrowRight, Check, ChevronRight, ClipboardPen, Crosshair, Ruler, RotateCcw, Target, X, Zap, AlertCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { loadProfileName } from "@/lib/profile";
import { loadActiveMarker, clearActiveSession } from "@/lib/active-session";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { fetchHandicapHistory, fetchPlayableBag, fetchSessions, fetchYardages } from "@/lib/db";
import { buildEvents, fetchTestsAndCombine, weeklyStreak, type ActivityEvent, type StreakInfo } from "@/lib/activity";
import { StreakSheet } from "@/components/StreakSheet";
import { fetchTrainingAids } from "@/lib/trainingAids";
import { loadTestAttempts, syncTestAttempts, passMark, testDef, type TestAttempt } from "@/lib/tests";
import { pickUpNext } from "@/lib/upNext";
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

const CALENDAR_REASON = "Pro shows your whole golf year: past months, what you did each day, and your practice patterns.";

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
  const [proReason, setProReason] = useState<string | null>(null);
  // Last finished test: this device's copy first, then the database copy
  const latest = (all: TestAttempt[]) => all[all.length - 1] ?? null;
  const [lastTest, setLastTest] = useState<TestAttempt | null>(() => latest(loadTestAttempts()));
  useEffect(() => { syncTestAttempts().then((all) => setLastTest(latest(all))); }, []);
  const [stats, setStats] = useState({ sessions: 0, balls: 0 });
  // Weekly streak: sessions, tests, Combines and logged rounds all count
  const [streak, setStreak] = useState<StreakInfo>({ current: 0, best: 0, thisWeekDone: false });
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [streakOpen, setStreakOpen] = useState(false);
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
        setEvents(all);
        setStreak(weeklyStreak(all));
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

      {statsStatus === "ready" && hasActivity && (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[
            { eyebrow: "Sessions", value: stats.sessions, sub: "this week" },
            { eyebrow: "Balls", value: stats.balls, sub: "this week" },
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
          {/* Weekly streak: tap for this month's calendar */}
          <button
            type="button"
            onClick={() => setStreakOpen(true)}
            aria-label={`${streak.current} week streak. Open calendar`}
            className="relative rounded-[22px] border border-border bg-card p-3 text-center active:bg-muted transition-colors"
          >
            {/* Same tap hint as the round stat tiles on Profile */}
            <ChevronRight className="absolute right-3 top-3.5 h-3 w-3 text-muted-foreground/60" aria-hidden />
            <Eyebrow>Streak</Eyebrow>
            <div className="mt-1">
              <StatNum value={streak.current} size={32} />
            </div>
            <p className="mt-0.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {streak.current === 1 ? "week" : "weeks"}
            </p>
          </button>
        </div>
      )}

      {/* Finish your setup: after the first session, until bag, yardages and aids are all saved */}
      {statsStatus === "ready" && hasHistory && setup && !(setup.bag && setup.yardages && setup.aids) && (
        <SetupCard setup={setup} />
      )}

      {/* Up next: one suggested action, once there's a session and nothing to resume */}
      {statsStatus === "ready" && hasHistory && !activeSession && (
        <UpNextCard lastTest={lastTest} />
      )}

      {/* Quick tools: for during and after a round, which have no tab */}
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground">
        Quick tools
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <ToolTile to="/yardages" title="Yardages" subtitle="Your carries, ready for the course" Icon={Ruler} />
        <ToolTile to="/profile" search={{ log: true }} title="Log a round" subtitle="Handicap and stats in a minute" Icon={ClipboardPen} />
      </div>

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

      <StreakSheet
        open={streakOpen}
        onClose={() => setStreakOpen(false)}
        streak={streak}
        events={events}
        isPro={isPro}
        onLocked={() => { setStreakOpen(false); setProReason(CALENDAR_REASON); }}
      />

      <ProModal
        open={proReason !== null}
        onClose={() => setProReason(null)}
        reason={proReason ?? undefined}
        feature={proReason === CALENDAR_REASON ? "golf_calendar" : undefined}
      />
    </AppShell>
  );
}

function UpNextCard({ lastTest }: { lastTest: TestAttempt | null }) {
  const next = pickUpNext({
    now: new Date(),
    lastTest: lastTest && {
      completedAt: lastTest.completedAt,
      hits: lastTest.hits,
      total: lastTest.total,
      testName: testDef(lastTest.testId).name,
      passed: lastTest.hits >= passMark(testDef(lastTest.testId), lastTest.total),
    },
  });
  const Icon = next.kind === "test" ? Crosshair : Target;
  return (
    <Link
      to={next.to}
      className="mt-4 block rounded-[22px] bg-primary p-4 shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)] transition active:scale-[0.99]"
    >
      <div className="flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/[0.18] bg-white/10">
          <Icon className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-white/70">Up next</p>
          <p className="mt-0.5 font-display text-[24px] leading-none text-white">{next.title}</p>
          <p className="mt-1 text-[13.5px] leading-snug text-white/70">{next.sub}</p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-primary">
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}

function ToolTile({ to, search, title, subtitle, Icon }: {
  to: "/yardages" | "/profile";
  search?: { log: true };
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Link
      to={to}
      search={search}
      className="relative block rounded-[22px] border border-border bg-card p-3.5 transition active:scale-[0.98]"
    >
      {/* Same tap hint as the Streak tile */}
      <ChevronRight className="absolute right-3.5 top-3.5 h-4 w-4 text-muted-foreground/60" aria-hidden />
      <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-primary text-primary-foreground">
        <Icon className="h-[18px] w-[18px]" />
      </div>
      <p className="mt-3 font-display text-[20px] leading-none">{title}</p>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{subtitle}</p>
    </Link>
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
