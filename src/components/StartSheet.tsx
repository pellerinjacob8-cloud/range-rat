import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ClipboardPen, Crosshair, Flag, Monitor, RotateCcw, Star, Target, X } from "lucide-react";
import { useUsual } from "@/lib/usual";
import { loadFavoritesAsync } from "@/lib/favorites";
import { BUILD_FOR_ME, BUILD_MYSELF, PRACTICE_AREAS, RUN_AGAIN_LABEL, TEST_YOUR_GAME, YOUR_SESSIONS, loadSessionCount, rememberSessionCount } from "@/components/PracticeAreas";
import { track } from "@/lib/trackEvent";
import { cn } from "@/lib/utils";
import { CARD_SUB, IconTile, NavCard, SOFT_TILE } from "@/components/NavCard";

export type StartStep = "root" | "practice" | "play";

interface StartSheetProps {
  open: boolean;
  step?: StartStep;
  // The Start button is on the right (collapsed menu), so pop out of there.
  fromRight?: boolean;
  onClose: () => void;
}

// The center Start button (and Home's two big buttons): pick Practice or
// Play, then one tap to what you came to do.
export function StartSheet({ open, step: initial = "root", fromRight = false, onClose }: StartSheetProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState<StartStep>(initial);
  const usual = useUsual(open);
  const [sessionCount, setSessionCount] = useState(loadSessionCount);
  // Stays mounted for the fold-back on close; `shown` drives the animation.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(initial);
    loadFavoritesAsync().then((f) => { setSessionCount(f.length); rememberSessionCount(f.length); }).catch(() => {});
  }, [open, initial]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // A light tap on phones that support it (Android). iPhone ignores it.
      try { navigator.vibrate?.(8); } catch { /* not supported */ }
      // Two frames so the closed state paints first and the pop can play.
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 190);
    return () => clearTimeout(t);
  }, [open]);

  if (!mounted) return null;

  const go = (choice: string, to: () => void) => {
    track("start_sheet_choice", { choice });
    onClose();
    to();
  };

  // Cards pop in one after another, fast enough for many times a day.
  const pop = (i: number): React.CSSProperties => ({ transitionDelay: `${40 + i * 45}ms` });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div
        data-shown={shown}
        className="rr-start-scrim absolute inset-0 bg-black/40 backdrop-blur-[6px]"
      />
      {/* Floats just above the Start button and grows out of it. */}
      <div
        data-shown={shown}
        style={fromRight ? { transformOrigin: "calc(100% - 30px) 100%" } : undefined}
        className="rr-start-panel relative mx-3 mb-[calc(108px+env(safe-area-inset-bottom))] w-[calc(100%-24px)] max-w-[406px] max-h-[calc(100dvh-140px)] overflow-y-auto rounded-[28px] bg-background px-4 pt-4 pb-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Start"
      >
        <div className="mb-3.5 flex items-center justify-between pl-1">
          {step === "root" ? (
            <h2 className="type-card">What are we doing?</h2>
          ) : (
            <button type="button" onClick={() => setStep("root")} className="-ml-1 flex min-h-[40px] items-center gap-1 text-left type-card">
              <ChevronLeft className="h-6 w-6 shrink-0 text-primary" />
              {step === "practice" ? "Where are you practicing?" : "Play"}
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === "root" && (
          <div className="grid grid-cols-2 gap-2.5">
            <NavCard layout="stack" className="rr-start-card min-h-[150px]" style={pop(0)} Icon={Target} title="Practice" sub="Range, putting, chipping or a test" onClick={() => setStep("practice")} />
            <NavCard layout="stack" className="rr-start-card min-h-[150px]" style={pop(1)} Icon={Flag} title="Play" sub="Log a round you played" onClick={() => setStep("play")} />
          </div>
        )}

        {step === "practice" && (
          <div key="practice" className="rr-step-in">
            {/* Side by side, like the Practice tab, so the test row stays in view */}
            <div className="mb-2.5 grid grid-cols-2 gap-2.5">
              {[
                { ...BUILD_FOR_ME, onClick: () => go("build_for_me", () => navigate({ to: "/practice", search: { open: "quiz" } })) },
                { ...BUILD_MYSELF, onClick: () => go("build_session", () => navigate({ to: "/custom-session" })) },
              ].map(({ label, sub, onClick }) => (
                <button key={label} type="button" onClick={onClick} className="min-w-0 rounded-[22px] bg-primary px-4 py-3 text-left">
                  <span className="block type-card-sm text-white">{label}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-white/70">{sub}</span>
                </button>
              ))}
            </div>
            <div className="overflow-hidden rounded-[22px] border border-border bg-card">
              {sessionCount > 0 && (
                <Row
                  Icon={Star}
                  title={YOUR_SESSIONS.label}
                  sub={YOUR_SESSIONS.sub(sessionCount)}
                  onClick={() => go("sessions", () => navigate({ to: "/practice", search: { open: "sessions" } }))}
                />
              )}
              {usual && (
                <Row
                  Icon={RotateCcw}
                  title={RUN_AGAIN_LABEL}
                  sub={usual.label}
                  first={sessionCount === 0}
                  onClick={() => go("run_again", () => navigate({ to: "/practice", search: { usual: true } }))}
                />
              )}
              {PRACTICE_AREAS.map(({ key, Icon, label, sub }, i) => (
                <Row
                  key={key}
                  Icon={Icon}
                  title={label}
                  sub={sub}
                  first={i === 0 && sessionCount === 0 && !usual}
                  onClick={() => go(key, () => key === "chipping"
                    ? navigate({ to: "/chipping" })
                    : navigate({ to: "/practice", search: { open: key } }))}
                />
              ))}
            </div>

            <p className="mt-5 mb-2 pl-1 text-muted-foreground type-label">{TEST_YOUR_GAME.label}</p>
            <div className="overflow-hidden rounded-[22px] border border-border bg-card">
              <Row Icon={Crosshair} title="Take a test" sub={TEST_YOUR_GAME.sub} onClick={() => go("test", () => navigate({ to: "/tests" }))} />
            </div>
          </div>
        )}

        {step === "play" && (
          <div key="play" className="rr-step-in">
            <p className="mb-2 pl-1 text-muted-foreground type-label">Log a round</p>
            <div className="grid grid-cols-2 gap-2.5">
              <NavCard layout="stack" Icon={ClipboardPen} title="Course" sub="18 or 9 holes outside" onClick={() => go("log_course", () => navigate({ to: "/stats", search: { log: true, where: "course" } }))} />
              <NavCard layout="stack" Icon={Monitor} title="Sim" sub="A round on a simulator" onClick={() => go("log_sim", () => navigate({ to: "/stats", search: { log: true, where: "sim" } }))} />
            </div>
            <p className={cn("mt-3 pl-1", CARD_SUB)}>
              Add your stats from the round. They show up in Stats, right next to your practice.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ Icon, title, sub, onClick, first = true }: { Icon: React.ComponentType<{ className?: string }>; title: string; sub: string; onClick: () => void; first?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("flex w-full min-h-[64px] items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted", !first && "border-t border-border")}
    >
      <IconTile Icon={Icon} size="sm" className={SOFT_TILE} />
      <span className="min-w-0 flex-1">
        <span className="block type-card-sm">{title}</span>
        <span className={cn("mt-0.5 block truncate", CARD_SUB)}>{sub}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}
