import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronLeft, Plus, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARD_SUB } from "@/components/NavCard";
import { parseHandicap } from "@/lib/signup";
import {
  MAX_QUIZ_MINUTES, MIN_QUIZ_MINUTES, QUIZ_BALLS, QUIZ_CLUBS, QUIZ_FOCUS, QUIZ_TIMES,
  ballsForMinutes, buildQuizSession, focusInfo, groupsInBag, minutesForBalls, quizBalls, quizLines,
  type QuizAnswers, type QuizClubGroup, type QuizFocus, type QuizSession,
} from "@/lib/quizPlan";
import { MAX_TARGET_BALLS, MIN_TARGET_BALLS, type PlanLevel, type SwingYards } from "@/lib/practicePlan";

// The Driving Range quiz: one question per card, nothing picked for you, then
// the session it built. Same pop, dim and blur as the Start menu.

// The first card asks for time or balls, whichever the golfer thinks in.
type Unit = "minutes" | "balls";
const UNITS: Record<Unit, { label: string; title: string; picks: number[]; min: number; max: number }> = {
  minutes: { label: "Minutes", title: "How much time do you have?", picks: QUIZ_TIMES, min: MIN_QUIZ_MINUTES, max: MAX_QUIZ_MINUTES },
  balls: { label: "Balls", title: "How many balls do you have?", picks: QUIZ_BALLS, min: MIN_TARGET_BALLS, max: MAX_TARGET_BALLS },
};

type Step = "time" | "clubs" | "focus" | "handicap" | "result";

interface QuizSheetProps {
  open: boolean;
  onClose: () => void;
  bag: { id: string; name: string; type?: string; ironNumber?: number }[];
  yardages: Record<string, SwingYards>;
  handicap?: number;
  cueLevel: PlanLevel;
  // No handicap on the account and never answered: adds one card
  askHandicap: boolean;
  onHandicap: (value: number | null) => void; // null: "I don't know"
  lastLabel: string | null; // the last session, when there is one to run again
  onRunLast: () => void;
  onMore: () => void; // the full plan screen: exact balls, length, add-ons, level
  onEdit: (session: QuizSession) => void;
  onStart: (session: QuizSession, answers: QuizAnswers) => void;
}

export const OPTION = "border transition-colors";
export const ON = "border-primary bg-primary text-primary-foreground";
export const OFF = "border-border bg-card text-foreground active:bg-muted";

export function QuizSheet(props: QuizSheetProps) {
  return (
    <QuizFrame open={props.open} onClose={props.onClose} label="Build a range session">
      <Quiz {...props} />
    </QuizFrame>
  );
}

// The pop up every quiz sits in (range, putting and chipping).
export function QuizFrame({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  // A new key each time it opens, so the quiz always starts empty.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (open) {
      setRound((n) => n + 1);
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 190);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div data-shown={shown} className="rr-start-scrim absolute inset-0 bg-black/40 backdrop-blur-[6px]" />
      <div
        data-shown={shown}
        className="rr-start-panel relative mx-3 mb-[calc(24px+env(safe-area-inset-bottom))] flex w-[calc(100%-24px)] max-w-[406px] max-h-[calc(100dvh-64px)] flex-col overflow-hidden rounded-[28px] bg-background shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <Fragment key={round}>{children}</Fragment>
      </div>
    </div>
  );
}

function Quiz({ onClose, bag, yardages, handicap, cueLevel, askHandicap, onHandicap, lastLabel, onRunLast, onMore, onEdit, onStart }: QuizSheetProps) {
  const [step, setStep] = useState<Step>("time");
  const [unit, setUnit] = useState<Unit>("minutes");
  const { picks, min, max } = UNITS[unit];
  const [time, setTime] = useState<number | "custom" | null>(null);
  const [customStr, setCustomStr] = useState("");
  const [clubs, setClubs] = useState<QuizClubGroup[]>([]);
  const [focus, setFocus] = useState<QuizFocus | null>(null);
  // Keeps the handicap card in the count after it's answered, so Back works.
  const [askedHandicap, setAskedHandicap] = useState(false);
  const [hcp, setHcp] = useState({ text: "", plus: false });

  const customSize = /^\d+$/.test(customStr) ? Number(customStr) : NaN;
  const customOk = customSize >= min && customSize <= max;
  const size = time === "custom" ? (customOk ? customSize : null) : time;
  const pickUnit = (u: Unit) => {
    if (u === unit) return;
    setUnit(u);
    setTime(null);
    setCustomStr("");
  };

  const inBag = useMemo(() => groupsInBag(bag), [bag]);
  const full = inBag.every((g) => clubs.includes(g));
  const toggleClub = (g: QuizClubGroup) =>
    setClubs((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));

  const steps: Step[] = ["time", "clubs", "focus", ...(askHandicap || askedHandicap ? ["handicap" as const] : []), "result"];
  const at = steps.indexOf(step);
  const back = () => setStep(steps[Math.max(0, at - 1)]);

  const answers: QuizAnswers | null = size && clubs.length && focus ? { [unit]: size, clubs, focus } : null;
  const session = useMemo(
    () => (step === "result" && answers ? buildQuizSession(answers, { handicap, cueLevel, bag, yardages }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, unit, size, clubs, focus, handicap, cueLevel, bag, yardages],
  );

  const hcpText = hcp.text.trim();
  const parsedHcp = parseHandicap(hcpText && hcp.plus ? `+${hcpText}` : hcpText);
  const hcpOk = !!hcpText && parsedHcp.valid && parsedHcp.value !== undefined;
  const answerHandicap = (value: number | null) => {
    setAskedHandicap(true);
    onHandicap(value);
    setStep("result");
  };

  const next = () => {
    if (step === "time") setStep("clubs");
    else if (step === "clubs") setStep("focus");
    else if (step === "focus") setStep(steps.includes("handicap") ? "handicap" : "result");
    else if (step === "handicap" && hcpOk) answerHandicap(parsedHcp.value!);
  };
  const canNext = step === "time" ? size !== null : step === "clubs" ? clubs.length > 0 : step === "focus" ? focus !== null : hcpOk;

  const title = {
    time: UNITS[unit].title,
    clubs: "What clubs are you hitting?",
    focus: "What do you want to work on?",
    handicap: "What's your handicap?",
    result: focus ? focusInfo(focus).session : "",
  }[step];
  const primary = "h-14 w-full rounded-[14px] bg-primary text-primary-foreground transition-opacity active:opacity-90 disabled:opacity-40 type-button";

  return (
    <>
      <QuizTop at={at} count={steps.length} onBack={back} onClose={onClose} />

      <div key={step} className="rr-step-in flex-1 overflow-y-auto px-5 pt-2 pb-3">
        {step === "result" && <p className="text-muted-foreground type-label">Built from your answers</p>}
        {step === "time" && (
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Time or balls">
            {(["minutes", "balls"] as const).map((u) => (
              <button key={u} type="button" role="tab" aria-selected={unit === u} onClick={() => pickUnit(u)}
                className={cn("h-9 rounded-full type-chip transition-colors", unit === u ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground")}>
                {UNITS[u].label}
              </button>
            ))}
          </div>
        )}
        <h2 className={cn("type-card", step === "result" && "mt-1")}>{title}</h2>

        {step === "time" && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={UNITS[unit].label}>
              {picks.map((t) => (
                <button key={t} type="button" role="radio" aria-checked={time === t} onClick={() => setTime(t)}
                  className={cn("h-12 rounded-[14px] type-item", OPTION, time === t ? ON : OFF)}>
                  {t} {unit}
                </button>
              ))}
              <button type="button" role="radio" aria-checked={time === "custom"} onClick={() => setTime("custom")}
                className={cn("col-span-2 h-12 rounded-[14px] type-item", OPTION, time === "custom" ? ON : OFF)}>
                Custom
              </button>
            </div>
            {time === "custom" && (
              <div className="mt-2 flex items-center gap-2.5">
                <input
                  type="text" inputMode="numeric" autoFocus aria-label={UNITS[unit].label}
                  value={customStr} maxLength={3}
                  onChange={(e) => setCustomStr(e.target.value.trim())}
                  onKeyDown={(e) => { if (e.key === "Enter" && canNext) next(); }}
                  placeholder={`${min} to ${max}`}
                  className="h-12 w-32 rounded-[14px] border border-border bg-background px-4 text-[17px] font-semibold tabular-nums outline-none focus:border-primary"
                />
                <span className={CARD_SUB}>{customStr && !customOk ? `Pick ${min} to ${max}` : unit}</span>
              </div>
            )}
            <p className={cn("mt-2 min-h-[20px] tabular-nums", CARD_SUB)} aria-live="polite">
              {!size ? "" : unit === "balls"
                ? `About ${minutesForBalls(size)} minutes, at 50 seconds a ball.`
                : `About ${ballsForMinutes(size)} balls, at 50 seconds a ball.`}
            </p>
            {lastLabel && (
              <button type="button" onClick={onRunLast} className="mt-1 flex min-h-[44px] w-full items-center gap-2 border-t border-border pt-3 text-left active:opacity-70">
                <RotateCcw className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="block text-[15px] font-bold text-primary">Run my last session again</span>
                  <span className={cn("block truncate", CARD_SUB)}>{lastLabel}</span>
                </span>
              </button>
            )}
          </>
        )}

        {step === "clubs" && (
          <>
            <p className={cn("mt-1", CARD_SUB)}>{full ? "Uses clubs from across your bag." : "Pick as many as you want."}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {!full && QUIZ_CLUBS.map((g) => {
                const have = inBag.includes(g.value);
                return (
                  <ClubTile key={g.value} label={g.label} sub={have ? undefined : "Not in your bag"} on={clubs.includes(g.value)} disabled={!have} onClick={() => toggleClub(g.value)} />
                );
              })}
              <ClubTile className="col-span-2" label="Full bag" on={full} onClick={() => setClubs(full ? [] : inBag)} />
            </div>
            {full && (
              <button type="button" onClick={() => setClubs([])} className="mt-1 h-11 text-[15px] font-bold text-primary active:opacity-70">
                Pick specific clubs
              </button>
            )}
          </>
        )}

        {step === "focus" && (
          <div className="mt-4 space-y-2" role="radiogroup" aria-label="Focus">
            {QUIZ_FOCUS.map((f) => (
              <button key={f.value} type="button" role="radio" aria-checked={focus === f.value} onClick={() => setFocus(f.value)}
                className={cn("block w-full rounded-[14px] px-4 py-2.5 text-left", OPTION, focus === f.value ? ON : OFF)}>
                <span className="block type-item">{f.label}</span>
                <span className={cn("block text-[13px] leading-snug", focus === f.value ? "text-primary-foreground/75" : "text-muted-foreground")}>{f.sub}</span>
              </button>
            ))}
          </div>
        )}

        {step === "handicap" && (
          <>
            <p className={cn("mt-1", CARD_SUB)}>It sets how big your targets are. You can change it in Profile.</p>
            <div className="mt-4 flex h-[62px] items-center gap-2.5 rounded-[14px] border-2 border-primary bg-primary/[0.04] pl-2.5 pr-4">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setHcp((p) => ({ ...p, plus: !p.plus }))}
                aria-pressed={hcp.plus}
                aria-label={hcp.plus ? "Plus handicap on" : "Plus handicap off"}
                className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors", hcp.plus ? ON : "border-border text-muted-foreground")}
              >
                <Plus className="h-5 w-5" strokeWidth={2.5} />
              </button>
              <input
                type="text" inputMode="decimal" autoFocus aria-label="Handicap"
                value={hcp.text}
                onChange={(e) => {
                  const v = e.target.value.trim().replace(",", ".");
                  setHcp((p) => (v.startsWith("+") ? { text: v.slice(1), plus: true } : { ...p, text: v }));
                }}
                onKeyDown={(e) => { if (e.key === "Enter") next(); }}
                placeholder="14.2"
                className="min-w-0 flex-1 bg-transparent font-stats text-[40px] leading-none text-primary outline-none placeholder:text-muted-foreground/30"
              />
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground">
              {hcpText && !hcpOk ? "Enter a number up to 54." : "Tap + for a plus handicap."}
            </p>
          </>
        )}

        {step === "result" && session && focus && (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="rounded-full bg-primary/10 px-3 py-1 text-primary type-chip">Focus: {focusInfo(focus).label}</span>
              <span className="text-[13px] font-semibold tabular-nums text-muted-foreground">{session.balls} balls · about {session.minutes} min</span>
            </div>
            <ul className="mt-4 divide-y divide-border rounded-[14px] border border-border bg-card">
              {quizLines(session.blocks, focus).map((l, i) => (
                <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-gold type-tag">{l.part}</span>
                    <span className="block truncate type-item">{l.clubs}</span>
                    <span className={cn("block truncate tabular-nums", CARD_SUB)}>{l.sub}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="font-stats text-[22px] leading-none tabular-nums text-primary">{l.balls}</span>
                    <span className="ml-1 text-[13px] text-muted-foreground">balls</span>
                  </span>
                </li>
              ))}
            </ul>
            {focus === "warmup" && answers && quizBalls(answers) > session.balls && (
              <p className={cn("mt-2.5", CARD_SUB)}>Kept short so you're fresh for the round.</p>
            )}
            {session.estimated && (
              <p className={cn("mt-2.5", CARD_SUB)}>
                Some targets use typical yardages. <Link to="/dial-in" className="font-semibold text-primary">Dial in yours</Link>
              </p>
            )}
          </>
        )}
      </div>

      <div className={cn("px-5 pt-1", step === "time" ? "pb-2" : "pb-5")}>
        {step === "result" ? (
          <>
            <button type="button" disabled={!session} onClick={() => session && answers && onStart(session, answers)} className={primary}>
              Start
            </button>
            <button type="button" disabled={!session} onClick={() => session && onEdit(session)} className="mt-1 h-11 w-full text-[15px] font-bold text-primary active:opacity-70">
              Edit
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={!canNext} onClick={next} className={primary}>
              {step === "handicap" || (step === "focus" && !steps.includes("handicap")) ? "Build my session" : "Next"}
            </button>
            {step === "time" && (
              <button type="button" onClick={onMore} className="mt-1 h-11 w-full text-[15px] font-bold text-primary active:opacity-70">
                More options
              </button>
            )}
            {step === "handicap" && (
              <button type="button" onClick={() => answerHandicap(null)} className="mt-1 h-11 w-full text-[15px] font-bold text-primary active:opacity-70">
                I don't know
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

// Back, the step dots and Close.
export function QuizTop({ at, count, onBack, onClose }: { at: number; count: number; onBack: () => void; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between px-3 pt-3">
      {at > 0 ? (
        <button type="button" onClick={onBack} className="flex h-10 items-center gap-0.5 pl-1 pr-3 text-[15px] font-bold text-muted-foreground active:text-foreground">
          <ChevronLeft className="h-5 w-5" /> Back
        </button>
      ) : <span className="h-10 w-[76px]" />}
      <div className="flex items-center gap-1.5" role="img" aria-label={`Step ${at + 1} of ${count}`}>
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className={cn("h-1.5 rounded-full transition-all duration-200", i === at ? "w-5 bg-primary" : i < at ? "w-1.5 bg-primary" : "w-1.5 bg-border")} />
        ))}
      </div>
      <span className="flex w-[76px] justify-end">
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center text-muted-foreground">
          <X className="h-5 w-5" />
        </button>
      </span>
    </div>
  );
}

export function ClubTile({ label, sub, on, disabled, onClick, className }: { label: string; sub?: string; on: boolean; disabled?: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={on}
      className={cn("flex min-h-[56px] items-center justify-between gap-2 rounded-[14px] px-3.5 py-2 text-left disabled:opacity-45", OPTION, on ? ON : OFF, className)}
    >
      <span className="min-w-0">
        <span className="block type-item leading-tight">{label}</span>
        {sub && <span className="block text-[12px] text-muted-foreground">{sub}</span>}
      </span>
      {on && <Check className="h-4 w-4 shrink-0" strokeWidth={3} />}
    </button>
  );
}
