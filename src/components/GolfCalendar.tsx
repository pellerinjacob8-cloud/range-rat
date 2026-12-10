import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Crown, Share } from "lucide-react";
import { toast } from "sonner";
import { drawMonthCard, monthSummary, shareMonthCard } from "@/lib/monthShare";
import { track } from "@/lib/trackEvent";
import { cn } from "@/lib/utils";
import {
  type ActivityEvent, type DayKind,
  MONTHS, currentMonth, dayKey, dayKinds, dayLabel, eventsOn, monthGrid, simDays, yearInsights,
} from "@/lib/activity";

// Habit tracker calendar: green = practiced, navy = played a round,
// gold = both on the same day. A white dot marks a simulator round. Free sees the current month. Pro can move
// between months, open a year view, tap a day for what was done, and see
// simple insights. Free gets one quiet Pro row, no pop-ups.

const KIND_BG: Record<DayKind, string> = {
  practice: "bg-[var(--ok)] text-white",
  played: "bg-primary text-primary-foreground",
  both: "bg-[var(--gold-line)] text-white",
};

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

export function CalendarLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3.5 text-[11px] font-semibold text-muted-foreground", className)}>
      {([["practice", "Practice"], ["played", "Played"], ["both", "Both"]] as const).map(([k, label]) => (
        <span key={k} className="flex items-center gap-1.5">
          <span className={cn("h-2.5 w-2.5 rounded-[3px]", KIND_BG[k])} />
          {label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className={cn("relative h-2.5 w-2.5 rounded-[3px]", KIND_BG.played)}>
          <span className="absolute right-[1px] top-[1px] h-[3px] w-[3px] rounded-full bg-white" />
        </span>
        Sim
      </span>
    </div>
  );
}

/** The 7 Eastern days (Monday to Sunday) of the week `today` falls in, as YYYY-MM-DD. */
function thisWeekKeys(today: string): string[] {
  const [y, m, d] = today.split("-").map(Number);
  const mondayOffset = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d - mondayOffset + i)).toISOString().slice(0, 10));
}

/** Slim this-week row (M to S, Monday to Sunday Eastern), colored like the month.
 *  `sm` is the Stats Streak card, `xs` is Home's narrow streak tile. */
const STRIP = {
  md: { grid: "gap-1.5", col: "gap-1", day: "text-[10px] tracking-[0.1em]", box: "h-7 rounded-[7px]", today: "ring-2 ring-offset-2 ring-offset-background ring-foreground/30", dot: "right-[3px] top-[3px] h-[5px] w-[5px]" },
  sm: { grid: "gap-1", col: "gap-0.5", day: "text-[9px]", box: "h-[18px] rounded-[5px]", today: "ring-[1.5px] ring-foreground/40", dot: "right-[2px] top-[2px] h-[4px] w-[4px]" },
  xs: { grid: "gap-[2px]", col: "gap-[1px]", day: "text-[8px] leading-none", box: "h-[11px] rounded-[3px]", today: "ring-1 ring-foreground/50", dot: "right-[1px] top-[1px] h-[3px] w-[3px]" },
};
export function WeekStrip({ events, size = "md" }: { events: ActivityEvent[]; size?: keyof typeof STRIP }) {
  const today = dayKey();
  const kinds = useMemo(() => dayKinds(events), [events]);
  const sims = useMemo(() => simDays(events), [events]);
  const st = STRIP[size];
  return (
    <div className={cn("grid grid-cols-7", st.grid)}>
      {thisWeekKeys(today).map((key, i) => {
        const kind = kinds.get(key);
        return (
          <div key={key} className={cn("flex flex-col items-center", st.col)}>
            <span className={cn("font-bold uppercase text-muted-foreground", st.day)}>{WEEKDAYS[i]}</span>
            <span
              aria-label={dayLabel(key)}
              className={cn(
                "relative w-full",
                st.box,
                kind ? KIND_BG[kind] : "bg-muted",
                key > today && "opacity-40",
                key === today && st.today,
              )}
            >
              {sims.has(key) && <span className={cn("absolute rounded-full bg-white", st.dot)} aria-hidden />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

interface GolfCalendarProps {
  events: ActivityEvent[];
  isPro: boolean;
  onLocked: () => void;
  streak?: number; // current weekly streak, shown on the shared image for this month
  // Balls hit in a month (Eastern), for the summary line and the shared image
  ballsIn?: (year: number, month: number) => number;
}

export function GolfCalendar({ events, isPro, onLocked, streak, ballsIn }: GolfCalendarProps) {
  const today = dayKey();
  const now = currentMonth();
  const [view, setView] = useState<"month" | "year">("month");
  const [shown, setShown] = useState(now);
  const [selected, setSelected] = useState<string | null>(null);

  const kinds = useMemo(() => dayKinds(events), [events]);
  const sims = useMemo(() => simDays(events), [events]);
  // Pro can go back to the first month with an activity (or January last year)
  const first = events[0] ? currentMonth(Date.parse(events[0].at)) : now;
  const earliest = first.year * 12 + first.month;

  const idx = shown.year * 12 + shown.month;
  const nowIdx = now.year * 12 + now.month;
  const minIdx = Math.min(earliest, (now.year - 1) * 12);
  const go = (delta: number) => {
    const next = Math.max(minIdx, Math.min(nowIdx, idx + delta));
    setShown({ year: Math.floor(next / 12), month: next % 12 });
    setSelected(null);
  };

  const insights = useMemo(() => (isPro ? yearInsights(events, shown.year) : null), [events, isPro, shown.year]);
  const selectedEvents = selected ? eventsOn(events, selected) : [];

  // Share my month: draw the story image ahead of the tap (Safari only opens
  // the share sheet straight from a tap). Free shares the current month,
  // which is the only month free can see.
  const isCurrent = idx === nowIdx;
  const [card, setCard] = useState<Blob | null>(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    if (view !== "month") return;
    let live = true;
    setCard(null);
    drawMonthCard(events, shown.year, shown.month, isCurrent && streak !== undefined ? streak : null, ballsIn ? ballsIn(shown.year, shown.month) : null)
      .then((b) => { if (live) setCard(b); })
      .catch(() => {});
    return () => { live = false; };
  }, [events, shown.year, shown.month, view, isCurrent, streak, ballsIn]);

  // "December: 412 balls · 7 practice days · 1 round" for the month on screen
  const summary = useMemo(() => {
    if (!ballsIn || view !== "month") return null;
    const s = monthSummary(events, shown.year, shown.month);
    const balls = ballsIn(shown.year, shown.month);
    const n = (v: number, one: string, many: string) => `${v.toLocaleString()} ${v === 1 ? one : many}`;
    return `${MONTHS[shown.month]}: ${n(balls, "ball", "balls")} · ${n(s.practiceDays, "practice day", "practice days")} · ${n(s.rounds, "round", "rounds")}`;
  }, [ballsIn, view, events, shown.year, shown.month]);

  const shareMonth = async () => {
    if (!card) return;
    setSharing(true);
    const result = await shareMonthCard(card, shown.year, shown.month);
    setSharing(false);
    if (result === "shared" || result === "downloaded") {
      track("calendar_shared", { current_month: isCurrent, method: result });
      if (result === "downloaded") toast("Image saved. Post it to your story.");
    } else if (result === "failed") {
      toast.error("Couldn't share right now. Try again.");
    }
  };

  return (
    <div>
      {/* Header: month or year, with Pro navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          {isPro && view === "month" && (
            <button type="button" onClick={() => go(-1)} disabled={idx <= minIdx} aria-label="Previous month"
              className="h-8 w-8 -ml-2 flex items-center justify-center rounded-full text-muted-foreground disabled:opacity-30 active:bg-muted">
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          <p className="text-[15px] font-semibold">
            {view === "month" ? `${MONTHS[shown.month]} ${shown.year}` : shown.year}
          </p>
          {isPro && view === "month" && (
            <button type="button" onClick={() => go(1)} disabled={idx >= nowIdx} aria-label="Next month"
              className="h-8 w-8 flex items-center justify-center rounded-full text-muted-foreground disabled:opacity-30 active:bg-muted">
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>
        {isPro && (
          <div className="flex rounded-[10px] border border-border p-0.5 text-[11px] font-bold uppercase tracking-[0.08em]">
            {(["month", "year"] as const).map((v) => (
              <button key={v} type="button" onClick={() => { setView(v); setSelected(null); }}
                className={cn("rounded-[8px] px-2.5 py-1", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {v}
              </button>
            ))}
          </div>
        )}
      </div>

      {view === "month" ? (
        <>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((d, i) => (
              <p key={i} className="text-center text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">{d}</p>
            ))}
            {monthGrid(shown.year, shown.month).flat().map((cell, i) => {
              if (!cell) return <span key={i} />;
              const kind = kinds.get(cell.key);
              const future = cell.key > today;
              const isToday = cell.key === today;
              const dot = sims.has(cell.key) && (
                <span className="absolute right-[3px] top-[3px] h-[5px] w-[5px] rounded-full bg-white" aria-hidden />
              );
              const cls = cn(
                "relative aspect-square w-full rounded-[8px] flex items-center justify-center text-[12px] font-semibold tabular-nums",
                kind ? KIND_BG[kind] : "bg-muted text-muted-foreground",
                future && "opacity-40",
                isToday && "ring-2 ring-offset-2 ring-offset-background ring-foreground/30",
                selected === cell.key && "ring-2 ring-offset-2 ring-offset-background ring-primary",
              );
              return isPro && !future ? (
                <button key={i} type="button" className={cls} aria-label={dayLabel(cell.key)}
                  onClick={() => setSelected(selected === cell.key ? null : cell.key)}>
                  {cell.date}{dot}
                </button>
              ) : (
                <span key={i} className={cls}>{cell.date}{dot}</span>
              );
            })}
          </div>

          {isPro && selected && (
            <div className="mt-3 rounded-[14px] border border-border bg-background p-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{dayLabel(selected)}</p>
              {selectedEvents.length === 0 ? (
                <p className="mt-1 text-[13px] text-muted-foreground">Nothing logged this day.</p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {selectedEvents.map((e, i) => (
                    <li key={i} className="flex items-center gap-2 text-[13px]">
                      <span className={cn("h-2 w-2 shrink-0 rounded-full", e.kind === "played" ? "bg-primary" : "bg-[var(--ok)]")} />
                      <span className="font-semibold">{e.label}</span>
                      {e.detail && <span className="text-muted-foreground">{e.detail}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">
          {MONTHS.map((name, m) => {
            const future = shown.year * 12 + m > nowIdx;
            return (
              <button key={name} type="button" disabled={future}
                onClick={() => { setShown({ year: shown.year, month: m }); setView("month"); }}
                className="text-left disabled:opacity-40">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{name.slice(0, 3)}</p>
                <div className="grid grid-cols-7 gap-[2px]">
                  {monthGrid(shown.year, m).flat().map((cell, i) => {
                    const kind = cell ? kinds.get(cell.key) : undefined;
                    return (
                      <span key={i} className={cn("aspect-square rounded-[2px]", !cell ? "" : kind ? KIND_BG[kind] : "bg-muted")} />
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <CalendarLegend className="mt-3" />

      {summary && <p className="mt-3 text-[13.5px] font-semibold tabular-nums">{summary}</p>}

      {view === "month" && (
        <button type="button" onClick={shareMonth} disabled={!card || sharing}
          className="mt-3 w-full h-11 rounded-[12px] border border-border bg-background text-[13px] font-bold uppercase tracking-[0.06em] text-primary inline-flex items-center justify-center gap-2 active:bg-muted disabled:opacity-60">
          <Share className="h-4 w-4" /> Share my month
        </button>
      )}

      {/* Pro insights for the year on screen */}
      {insights && (
        <div className="mt-4 rounded-[14px] border border-border bg-background p-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{shown.year} so far</p>
          <div className="mt-2 grid grid-cols-2 gap-y-2.5 gap-x-3">
            {[
              { label: "Practice days", value: insights.practiceDays },
              { label: "Rounds played", value: insights.roundsPlayed },
              { label: "Practice weeks", value: insights.practiceWeeks },
              { label: "Weeks you played", value: insights.playWeeks },
            ].map(({ label, value }) => (
              <div key={label}>
                <p className="font-stats text-[24px] leading-none text-primary tabular-nums">{value}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
          {(insights.topWeekday || insights.bestStreak > 1) && (
            <p className="mt-3 text-[13px] text-muted-foreground leading-snug">
              {insights.topWeekday && <>You practice most on <span className="font-semibold text-foreground">{insights.topWeekday}</span>. </>}
              {insights.bestStreak > 1 && <>Best run this year: <span className="font-semibold text-foreground">{insights.bestStreak} weeks</span>.</>}
            </p>
          )}
        </div>
      )}

      {/* Free: one quiet Pro row, opened only by a tap */}
      {!isPro && (
        <button type="button" onClick={onLocked}
          className="mt-4 w-full flex items-center gap-3 rounded-[14px] border border-gold-border bg-gold-bg px-3 py-2.5 text-left active:opacity-90">
          <Crown className="h-4 w-4 shrink-0 text-gold" />
          <span className="flex-1 text-[13px] leading-snug">
            <span className="font-semibold">See your whole year.</span>{" "}
            <span className="text-muted-foreground">Past months, tap any day, and your practice patterns.</span>
          </span>
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">Pro</span>
        </button>
      )}
    </div>
  );
}
