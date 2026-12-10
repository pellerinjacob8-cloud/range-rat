import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ClipboardPen, Crosshair, Flag, Monitor, RotateCcw, Star, Target, X } from "lucide-react";
import { useUsual } from "@/lib/usual";
import { loadFavoritesAsync } from "@/lib/favorites";
import { PRACTICE_AREAS, YOUR_SESSIONS } from "@/components/PracticeAreas";
import { track } from "@/lib/trackEvent";
import { cn } from "@/lib/utils";

export type StartStep = "root" | "practice" | "play";

interface StartSheetProps {
  open: boolean;
  step?: StartStep;
  onClose: () => void;
}

// The center Start button (and Home's two big buttons): pick Practice or
// Play, then one tap to what you came to do.
export function StartSheet({ open, step: initial = "root", onClose }: StartSheetProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState<StartStep>(initial);
  const usual = useUsual(open);
  const [sessionCount, setSessionCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    setStep(initial);
    loadFavoritesAsync().then((f) => setSessionCount(f.length)).catch(() => {});
  }, [open, initial]);

  if (!open) return null;

  const go = (choice: string, to: () => void) => {
    track("start_sheet_choice", { choice });
    onClose();
    to();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/[0.44]" />
      <div
        className="relative w-full max-w-[430px] max-h-[88dvh] overflow-y-auto rounded-t-[28px] bg-background px-5 pt-4 pb-[calc(24px+env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Start"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
        <div className="mb-4 flex items-center justify-between">
          {step === "root" ? (
            <h2 className="font-display text-[28px] leading-none">What are we doing?</h2>
          ) : (
            <button type="button" onClick={() => setStep("root")} className="-ml-1 flex min-h-[40px] items-center gap-1 text-left font-display text-[26px] leading-tight">
              <ChevronLeft className="h-6 w-6 shrink-0 text-primary" />
              {step === "practice" ? "Where are you practicing?" : "Play"}
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === "root" && (
          <div className="grid grid-cols-2 gap-2.5">
            <BigChoice Icon={Target} title="Practice" sub="Range, putting, chipping or a test" onClick={() => setStep("practice")} />
            <BigChoice Icon={Flag} title="Play" sub="Log a round you played" onClick={() => setStep("play")} />
          </div>
        )}

        {step === "practice" && (
          <div>
            {usual && (
              <button
                type="button"
                onClick={() => go("usual", () => navigate({ to: "/practice", search: { usual: true } }))}
                className="mb-2.5 flex w-full items-center gap-3.5 rounded-[20px] border-2 border-primary bg-card px-4 py-3.5 text-left transition active:scale-[0.99] active:bg-muted"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <RotateCcw className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Your usual</span>
                  <span className="mt-0.5 block truncate text-[16px] font-semibold">{usual.label}</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            )}
            <div className="overflow-hidden rounded-[20px] border border-border bg-card">
              {PRACTICE_AREAS.map(({ key, Icon, label, sub }, i) => (
                <Row
                  key={key}
                  Icon={Icon}
                  title={label}
                  sub={sub}
                  first={i === 0}
                  onClick={() => go(key, () => key === "chipping"
                    ? navigate({ to: "/chipping" })
                    : navigate({ to: "/practice", search: { open: key } }))}
                />
              ))}
              <Row
                Icon={Star}
                title={YOUR_SESSIONS.label}
                sub={YOUR_SESSIONS.sub(sessionCount)}
                first={false}
                onClick={() => go("sessions", () => navigate({ to: "/practice", search: { open: "sessions" } }))}
              />
            </div>

            <p className="mt-5 mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Or test your game</p>
            <div className="overflow-hidden rounded-[20px] border border-border bg-card">
              <Row Icon={Crosshair} title="Take a test" sub="Stock tests, putting tests and the Combine" onClick={() => go("test", () => navigate({ to: "/tests" }))} />
            </div>
          </div>
        )}

        {step === "play" && (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Log a round</p>
            <div className="grid grid-cols-2 gap-2.5">
              <BigChoice Icon={ClipboardPen} title="Course" sub="18 or 9 holes outside" onClick={() => go("log_course", () => navigate({ to: "/stats", search: { log: true, where: "course" } }))} />
              <BigChoice Icon={Monitor} title="Sim" sub="A round on a simulator" onClick={() => go("log_sim", () => navigate({ to: "/stats", search: { log: true, where: "sim" } }))} />
            </div>
            <p className="mt-3 text-[13px] text-muted-foreground leading-snug">
              Add your stats from the round. They show up in Stats, right next to your practice.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function BigChoice({ Icon, title, sub, onClick }: { Icon: React.ComponentType<{ className?: string }>; title: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start rounded-[22px] border border-border bg-card p-4 text-left transition active:scale-[0.98] active:bg-muted"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-[13px] bg-primary text-primary-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <span className="mt-3 font-display text-[24px] leading-none">{title}</span>
      <span className="mt-1 text-[13px] leading-snug text-muted-foreground">{sub}</span>
    </button>
  );
}

function Row({ Icon, title, sub, onClick, first = true }: { Icon: React.ComponentType<{ className?: string }>; title: string; sub: string; onClick: () => void; first?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted", !first && "border-t border-border")}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-muted text-primary">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold">{title}</span>
        <span className="block text-[12.5px] text-muted-foreground">{sub}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
