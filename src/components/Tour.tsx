import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Compass, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BallSlots } from "@/components/BallSlots";
import { CARD_SUB, CARD_SURFACE, IconTile, SOFT_TILE } from "@/components/NavCard";
import { loadActiveMarker } from "@/lib/active-session";
import { fetchYardages } from "@/lib/db";
import { currentOffer, endTour, goToStep, skipOffer, startTour, useTourRun, type TourRun } from "@/lib/tour";

// ─── Home card ───────────────────────────────────────────────────────────────

// Offered once. Later stops come back as a "What's new" card for just that one.
export function TourOffer({ className }: { className?: string }) {
  const run = useTourRun();
  const [skipped, setSkipped] = useState(false);
  const offer = run || skipped ? null : currentOffer();
  if (!offer) return null;
  const isNew = offer.kind === "new";

  return (
    <div className={cn(CARD_SURFACE, "flex min-h-[68px] items-center overflow-hidden", className)}>
      <button
        type="button"
        onClick={() => startTour("offer", offer)}
        className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-3 pl-4 text-left transition-colors active:bg-muted"
      >
        <IconTile Icon={Compass} size="sm" className={SOFT_TILE} />
        <span className="min-w-0 flex-1">
          <span className="block type-card-sm">{isNew ? "What's new" : "Show me around"}</span>
          <span className={cn("mt-0.5 block truncate", CARD_SUB)}>
            {isNew ? offer.stops.map((s) => s.title).join(", ") : "30 seconds"}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => { skipOffer(offer); setSkipped(true); }}
        className="self-stretch px-4 text-muted-foreground type-chip active:text-foreground"
      >
        Skip
      </button>
    </div>
  );
}

// ─── The stops ───────────────────────────────────────────────────────────────

interface Box { top: number; left: number; width: number; height: number; screen: number }

const PAD = 6;    // light around the target
const GAP = 14;   // between the light and the card
const EDGE = 24;  // card to the screen edge
const WAIT_MS = 2500; // slow screen or nothing to light up: plain card instead

// One box around every element with this data-tour name, or null.
function measure(target: string): Box | null {
  let top = Infinity, left = Infinity, right = -Infinity, bottom = -Infinity;
  document.querySelectorAll(`[data-tour~="${target}"]`).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  });
  if (top === Infinity) return null;
  return {
    top: Math.round(top - PAD),
    left: Math.round(left - PAD),
    width: Math.round(right - left + PAD * 2),
    height: Math.round(bottom - top + PAD * 2),
    screen: window.innerHeight,
  };
}

const sameBox = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height && a.screen === b.screen);

// Mounted once in __root.tsx, so it stays up while the screens change behind it.
export function TourHost() {
  const run = useTourRun();
  return run ? <TourOverlay run={run} /> : null;
}

function TourOverlay({ run }: { run: TourRun }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { stops, step, kind } = run;
  const closing = step >= stops.length;
  const stop = closing ? null : stops[step];
  // Practice opens straight into a session in progress, so point at its tab instead.
  const place = useMemo(
    () => (!stop ? { route: "/" as const, target: undefined } : stop.whileActive && loadActiveMarker() ? stop.whileActive : stop),
    [stop],
  );
  const { route, target } = place;
  const arrived = pathname === route;

  // Golfers who already have yardages get a look at them instead of "add".
  const [hasYardages, setHasYardages] = useState(false);
  useEffect(() => {
    fetchYardages()
      .then((y) => setHasYardages(Object.values(y).some((c) => c.halfSwing != null || c.threeQuarterSwing != null || c.fullSwing != null)))
      .catch(() => {});
  }, []);

  // Open the stop's screen. Leaving it any other way (the phone's back
  // button) ends the walk through instead of pulling the golfer back.
  const landedOn = useRef(-1);
  useEffect(() => {
    if (arrived) landedOn.current = step;
    else if (landedOn.current === step) endTour();
    else navigate({ to: route, replace: true });
  }, [arrived, step, route, navigate]);

  // Follow the target while the screen loads and settles.
  const [box, setBox] = useState<Box | null>(null);
  const [readyStep, setReadyStep] = useState(-1);
  const ready = readyStep === step;
  useEffect(() => {
    if (!arrived) return;
    window.scrollTo(0, 0); // also opens the bottom menu if it was folded
    if (!target) {
      setBox(null);
      setReadyStep(step);
      return;
    }
    const startedAt = performance.now();
    let raf = 0;
    const follow = () => {
      const next = measure(target);
      if (next || performance.now() - startedAt > WAIT_MS) {
        setBox((prev) => (sameBox(prev, next) ? prev : next));
        setReadyStep(step);
      }
      raf = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [arrived, target, step]);

  // The page behind holds still.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") endTour(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cardRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(0);
  useLayoutEffect(() => { if (cardRef.current) setCardHeight(cardRef.current.offsetHeight); });
  useEffect(() => { if (ready) cardRef.current?.focus({ preventScroll: true }); }, [ready, step]);

  // Tab stays inside the card.
  const onTab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !cardRef.current) return;
    const buttons = cardRef.current.querySelectorAll("button");
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // Under the light if it fits, else above it, else at the bottom of the screen.
  const light = ready ? box : null;
  let position: React.CSSProperties = { bottom: `calc(${EDGE}px + env(safe-area-inset-bottom))` };
  if (light) {
    const under = light.top + light.height + GAP;
    const above = light.top - GAP - cardHeight;
    if (under + cardHeight + EDGE <= light.screen) position = { top: under };
    else if (above >= EDGE) position = { top: above };
  }

  const isLast = kind === "new" && step === stops.length - 1;
  const primary = "h-12 flex-1 rounded-[14px] bg-primary px-4 text-primary-foreground transition-opacity active:opacity-90 type-button";

  return (
    <div className="fixed inset-0 z-[70] touch-none">
      {light ? (
        <div
          aria-hidden
          className="absolute"
          style={{
            top: light.top,
            left: light.left,
            width: light.width,
            height: light.height,
            borderRadius: stop?.round ? 9999 : 26,
            boxShadow: "0 0 0 2px rgba(255,255,255,0.7), 0 0 0 9999px rgba(0,0,0,0.6)",
          }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-black/60" />
      )}

      {ready && (
        <div className="absolute inset-x-0 flex justify-center px-3" style={position}>
          <div
            key={step}
            ref={cardRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-title"
            tabIndex={-1}
            onKeyDown={onTab}
            className="w-full max-w-[406px] rounded-[28px] bg-background p-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] outline-none animate-in fade-in duration-200 motion-reduce:animate-none"
          >
            {closing ? (
              <>
                <h2 id="tour-title" className="type-card">Practice it, score it, test it, see it improve.</h2>
                <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">That's the loop.</p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      endTour();
                      if (hasYardages) navigate({ to: "/yardages" });
                      else navigate({ to: "/profile", search: { view: "yardage" } });
                    }}
                    className={primary}
                  >
                    {hasYardages ? "See your yardages" : "Add your yardages"}
                  </button>
                  <button type="button" onClick={endTour} className="h-12 px-4 text-muted-foreground type-chip active:text-foreground">
                    Later
                  </button>
                </div>
              </>
            ) : stop && (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-muted-foreground tabular-nums type-label">
                    {kind === "new" ? "What's new" : `${step + 1} of ${stops.length}`}
                  </p>
                  <button type="button" onClick={endTour} aria-label="Close" className="-mr-2 -mt-2 flex h-10 w-10 items-center justify-center text-muted-foreground">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <h2 id="tour-title" className="type-card">{stop.title}</h2>
                <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">{stop.body}</p>
                {stop.sample === "score" && (
                  <div className="mt-3 rounded-[14px] bg-muted/60 px-3 py-3">
                    <BallSlots taps="hhmhmh" balls={6} need={4} />
                    <p className="mt-2 text-center text-[13px] font-semibold tabular-nums text-muted-foreground">4 of 6 hit. Passed.</p>
                  </div>
                )}
                <div className="mt-4 flex gap-2">
                  {step > 0 && (
                    <button type="button" onClick={() => goToStep(step - 1)} className="h-12 px-4 text-muted-foreground type-chip active:text-foreground">
                      Back
                    </button>
                  )}
                  <button type="button" onClick={() => (isLast ? endTour() : goToStep(step + 1))} className={primary}>
                    {isLast ? "Got it" : "Next"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
