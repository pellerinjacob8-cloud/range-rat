import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARD_SUB } from "@/components/NavCard";
import { ClubTile, OFF, ON, OPTION, QuizFrame, QuizTop } from "@/components/QuizSheet";
import { ShortTarget } from "@/components/DispersionCircle";
import { Switch } from "@/components/ui/switch";
import type { ChipLie } from "@/lib/drills";
import { CHIP_CIRCLES_FT, LIES, MAX_SET_SIZE, ruleTag, shortTag } from "@/lib/shortGame";
import {
  DEFAULT_CIRCLE, IN_HAND, SHORT_GOALS, SHORT_SIZES, ZONES,
  buildShortQuiz, goalInfo, loadShortQuiz, puttParts, saveShortQuiz, setLabels, setsLine, shortQuizBalls, tapEachBall,
  type ShortQuizAnswers, type ShortQuizKind, type ShortQuizSession, type ShortZone,
} from "@/lib/shortQuiz";

// The Putting and Chipping quiz: same pop up and steps as the Driving Range
// quiz. It opens on the golfer's last answers.

type Unit = "minutes" | "balls";
type Step = "size" | "lie" | "zone" | "goal" | "result";
const STEPS: Record<ShortQuizKind, Step[]> = {
  chip: ["size", "lie", "zone", "goal", "result"],
  putt: ["size", "goal", "result"],
};

interface ShortQuizSheetProps {
  kind: ShortQuizKind;
  open: boolean;
  onClose: () => void;
  bag: { id: string; name: string; type?: string; ironNumber?: number }[];
  handicap?: number;
  onEdit: (session: ShortQuizSession) => void;
  onStart: (session: ShortQuizSession, answers: ShortQuizAnswers) => void;
}

export function ShortQuizSheet(props: ShortQuizSheetProps) {
  return (
    <QuizFrame open={props.open} onClose={props.onClose} label={props.kind === "putt" ? "Build a putting session" : "Build a chipping session"}>
      <ShortQuiz {...props} />
    </QuizFrame>
  );
}

// A row of number tiles plus one to type your own.
function NumberPick({ picks, value, onChange, min, max, other, label }: {
  picks: number[]; value: number | null; onChange: (n: number | null) => void; min: number; max: number; other: string; label: string;
}) {
  const [typing, setTyping] = useState(value !== null && !picks.includes(value));
  const [text, setText] = useState(typing ? String(value) : "");
  const type = (raw: string) => {
    const t = raw.trim();
    setText(t);
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    onChange(n >= min && n <= max ? n : null);
  };
  const tile = "h-12 rounded-[14px] type-item tabular-nums";
  return (
    <>
      <div className={cn("mt-2 grid gap-2", picks.length === 3 ? "grid-cols-4" : "grid-cols-5")} role="radiogroup" aria-label={label}>
        {picks.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={!typing && value === n} onClick={() => { setTyping(false); onChange(n); }}
            className={cn(tile, OPTION, !typing && value === n ? ON : OFF)}>
            {n}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={typing} onClick={() => { setTyping(true); type(text); }}
          className={cn(tile, OPTION, typing ? ON : OFF)}>
          Other
        </button>
      </div>
      {typing && (
        <div className="mt-2 flex items-center gap-2.5">
          <input
            type="text" inputMode="numeric" autoFocus={!text} aria-label={label} value={text} maxLength={3}
            onChange={(e) => type(e.target.value)}
            placeholder={`${min} to ${max}`}
            className="h-12 w-32 rounded-[14px] border border-border bg-background px-4 text-[17px] font-semibold tabular-nums outline-none focus:border-primary"
          />
          <span className={CARD_SUB}>{text && value === null ? `Pick ${min} to ${max}` : other}</span>
        </div>
      )}
    </>
  );
}

function ShortQuiz({ kind, onClose, bag, handicap, onEdit, onStart }: ShortQuizSheetProps) {
  const [last] = useState(() => loadShortQuiz(kind));
  const [step, setStep] = useState<Step>("size");
  const [inHand, setInHand] = useState<number | null>(last.inHand ?? null);
  const [unit, setUnit] = useState<Unit>(last.balls ? "balls" : "minutes");
  const [size, setSize] = useState<number | null>(last.balls ?? last.minutes ?? null);
  const [lies, setLies] = useState<ChipLie[]>(last.lies ?? []);
  const [zones, setZones] = useState<ShortZone[]>(last.zones ?? []);
  const [goal, setGoal] = useState(last.goal ?? null);
  const [radius, setRadius] = useState(last.radius ?? DEFAULT_CIRCLE);
  const [tapEach, setTapEach] = useState(!!last.tapEach);
  const [moreOpen, setMoreOpen] = useState(false);

  const steps = STEPS[kind];
  const at = steps.indexOf(step);
  const answered: Record<Exclude<Step, "result">, boolean> = {
    size: inHand !== null && size !== null,
    lie: lies.length > 0,
    zone: zones.length > 0,
    goal: goal !== null,
  };
  const ready = steps.every((s) => s === "result" || answered[s]);
  const answers: ShortQuizAnswers | null = ready && inHand && size && goal
    ? { inHand, [unit]: size, zones, lies, goal, radius }
    : null;
  const session = useMemo(
    () => (step === "result" && answers ? buildShortQuiz(kind, answers, { handicap, bag }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, inHand, unit, size, lies, zones, goal, radius, handicap, bag],
  );

  const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const balls = inHand && size ? shortQuizBalls(kind, { inHand, [unit]: size }) : null;
  const go = (s: Step) => { setStep(s); setMoreOpen(false); };
  const toResult = () => {
    if (!answers) return;
    saveShortQuiz(kind, { ...answers, tapEach });
    go("result");
  };
  const next = () => (steps[at + 1] === "result" ? toResult() : go(steps[at + 1]));
  // Start and Edit use the same blocks, scored by the set or ball by ball.
  const finish = (then: (s: ShortQuizSession) => void) => {
    if (!session || !answers) return;
    saveShortQuiz(kind, { ...answers, tapEach });
    then(tapEach ? { ...session, blocks: tapEachBall(session.blocks) } : session);
  };

  const circle = goal === "landing" || goal === "ladder" || goal === "pressure" ? radius : undefined;
  const labels = session ? setLabels(session.blocks) : [];
  const title = {
    size: "How many balls do you have with you?",
    lie: "Where are you chipping from?",
    zone: "How far out?",
    goal: "What do you want to work on?",
    result: goalInfo(kind, goal ?? "")?.session ?? "",
  }[step];
  const primary = "h-14 w-full rounded-[14px] bg-primary text-primary-foreground transition-opacity active:opacity-90 disabled:opacity-40 type-button";
  const quiet = "mt-1 h-11 w-full text-[15px] font-bold text-primary active:opacity-70";
  const allLies = LIES.every((l) => lies.includes(l.value));
  const allZones = zones.length === ZONES.length;

  return (
    <>
      <QuizTop at={at} count={steps.length} onBack={() => go(steps[Math.max(0, at - 1)])} onClose={onClose} />

      <div key={step} className="rr-step-in flex-1 overflow-y-auto px-5 pt-2 pb-3">
        {step === "result" && <p className="text-muted-foreground type-label">Built from your answers</p>}
        <h2 className={cn("type-card", step === "result" && "mt-1")}>{title}</h2>

        {step === "size" && (
          <>
            <p className={cn("mt-1", CARD_SUB)}>You'll hit these, go get them, then hit them again. That's one set.</p>
            <NumberPick label="Balls with you" picks={IN_HAND} value={inHand} onChange={setInHand} min={1} max={MAX_SET_SIZE} other="balls" />
            <h3 className="mt-5 type-card-sm">How long a session?</h3>
            <div className="mt-2 grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Minutes or balls">
              {(["minutes", "balls"] as const).map((u) => (
                <button key={u} type="button" role="tab" aria-selected={unit === u}
                  onClick={() => { if (u !== unit) { setUnit(u); setSize(null); } }}
                  className={cn("h-9 rounded-full type-chip transition-colors", unit === u ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground")}>
                  {u === "minutes" ? "Minutes" : "Balls"}
                </button>
              ))}
            </div>
            <NumberPick key={unit} label={unit === "minutes" ? "Minutes" : "Total balls"} {...SHORT_SIZES[kind][unit]} value={size} onChange={setSize} other={unit} />
            <p className="mt-3 min-h-[22px] text-[15px] font-semibold tabular-nums" aria-live="polite">
              {balls && inHand ? kind === "putt" ? (unit === "minutes" ? `About ${balls} putts` : "") : `${unit === "minutes" ? "About " : ""}${balls} balls = ${setsLine(balls, inHand)}` : ""}
            </p>
          </>
        )}

        {step === "lie" && (
          <>
            <p className={cn("mt-1", CARD_SUB)}>Pick as many as you want.</p>
            <div className="mt-3 space-y-2">
              {LIES.map((l) => (
                <ClubTile key={l.value} className="w-full" label={l.label} on={lies.includes(l.value)} onClick={() => setLies((p) => toggle(p, l.value))} />
              ))}
              <ClubTile className="w-full" label="Mix of all three" on={allLies} onClick={() => setLies(allLies ? [] : LIES.map((l) => l.value))} />
            </div>
          </>
        )}

        {step === "zone" && (
          <>
            <p className={cn("mt-1", CARD_SUB)}>Pick as many as you want.</p>
            <div className="mt-3 space-y-2">
              {ZONES.map((z) => (
                <PickRow key={z.value} label={z.label} sub={z.sub} on={zones.includes(z.value)} onClick={() => setZones((p) => toggle(p, z.value))} />
              ))}
              <PickRow label="Mix" sub="All three distances" on={allZones} onClick={() => setZones(allZones ? [] : ZONES.map((z) => z.value))} />
            </div>
          </>
        )}

        {step === "goal" && (
          <div className="mt-4 space-y-2" role="radiogroup" aria-label="Goal">
            {SHORT_GOALS[kind].map((g) => (
              <PickRow key={g.value} radio label={g.label} sub={g.sub} on={goal === g.value} onClick={() => setGoal(g.value)} />
            ))}
          </div>
        )}

        {step === "result" && session && answers && (
          <>
            {kind === "putt" ? (
              <p className={cn("mt-1 tabular-nums", CARD_SUB)}>
                {goal === "streak" ? `At least ${session.balls} putts, misses add more` : `${session.balls} putts`} · about {session.minutes} min
              </p>
            ) : (
              <>
                <p className="mt-2 text-[15px] font-semibold tabular-nums">{setsLine(session.balls, answers.inHand)}</p>
                <p className={cn("tabular-nums", CARD_SUB)}>{session.balls} balls · about {session.minutes} min</p>
              </>
            )}

            {kind === "chip" && goal !== "contact" && (
              <div className="mt-3">
                <ShortTarget radius={circle} />
                {circle && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Circle size">
                    {CHIP_CIRCLES_FT.map((ft) => (
                      <button key={ft} type="button" role="radio" aria-checked={radius === ft} onClick={() => setRadius(ft)}
                        className={cn("h-10 rounded-full type-chip", OPTION, radius === ft ? ON : OFF)}>
                        {ft} ft
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-2 text-center text-[13px] font-semibold text-muted-foreground">
                  {circle ? `Hit = inside ${circle} ft` : "Hit = chip and one putt"}
                </p>
              </div>
            )}

            {kind === "putt" ? (
              <ol className="mt-3 divide-y divide-border rounded-[14px] border border-border bg-card">
                {puttParts(session.blocks).map((p) => (
                  <li key={p.label} className="flex items-start gap-3 px-3.5 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-gold type-tag">{p.label}</span>
                      <span className="block type-item">{p.name}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-foreground/80">{p.how}</span>
                      <span className={cn("mt-0.5 block tabular-nums", CARD_SUB)}>{p.line}</span>
                    </span>
                    <span className="shrink-0 pt-3 text-right">
                      <span className="font-stats text-[22px] leading-none tabular-nums text-primary">{p.balls}{p.streak ? "+" : ""}</span>
                      <span className="ml-1 text-[13px] text-muted-foreground">putts</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
            <ul className="mt-3 divide-y divide-border rounded-[14px] border border-border bg-card">
              {session.blocks.map((b, i) => (
                <li key={b.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-gold type-tag">{labels[i]}</span>
                    <span className="block type-item">{shortTag(b.short!)}</span>
                    <span className={cn("block tabular-nums", CARD_SUB)}>
                      {[
                        b.club,
                        b.score ? `${ruleTag(b.score, b.short)}, pass ${b.score.need} of ${b.balls}` : "No score",
                      ].join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="font-stats text-[22px] leading-none tabular-nums text-primary">{b.balls}</span>
                    <span className="ml-1 text-[13px] text-muted-foreground">balls</span>
                  </span>
                </li>
              ))}
            </ul>
            )}
          </>
        )}
      </div>

      <div className="px-5 pt-1 pb-3">
        {step === "result" ? (
          <>
            {moreOpen && (
              <label className="flex items-center justify-between gap-3 mb-2 rounded-[14px] border border-border bg-card px-3.5 py-3">
                <span>
                  <span className="block type-item">Tap each ball</span>
                  <span className={cn("block", CARD_SUB)}>Score every ball instead of once per set.</span>
                </span>
                <Switch checked={tapEach} onCheckedChange={setTapEach} aria-label="Tap each ball" />
              </label>
            )}
            <button type="button" disabled={!session} onClick={() => finish((s) => onStart(s, answers!))} className={primary}>Start</button>
            <div className="grid grid-cols-2">
              <button type="button" disabled={!session} onClick={() => finish(onEdit)} className={quiet}>Edit</button>
              <button type="button" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} className={cn(quiet, "inline-flex items-center justify-center gap-1")}>
                More options <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", moreOpen && "rotate-180")} />
              </button>
            </div>
          </>
        ) : (
          <>
            <button type="button" disabled={!answered[step]} onClick={next} className={primary}>
              {steps[at + 1] === "result" ? "Build my session" : "Next"}
            </button>
            {/* Everything is filled in from last time: skip to the session */}
            {step === "size" && ready && (
              <button type="button" onClick={toResult} className={quiet}>Build with my last answers</button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function PickRow({ label, sub, on, radio, onClick }: { label: string; sub: string; on: boolean; radio?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...(radio ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}
      className={cn("block w-full rounded-[14px] px-4 py-2.5 text-left", OPTION, on ? ON : OFF)}
    >
      <span className="block type-item">{label}</span>
      <span className={cn("block text-[13px] leading-snug", on ? "text-primary-foreground/75" : "text-muted-foreground")}>{sub}</span>
    </button>
  );
}
