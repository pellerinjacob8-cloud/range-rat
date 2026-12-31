import { useEffect, useRef } from "react";
import { AUTO_ADVANCE_MS, type useAutoAdvance } from "@/lib/autoAdvance";
import { cn } from "@/lib/utils";

// The Next button on screens that move on by themselves after a score: it
// fills left to right in a darker navy while it waits. On a small phone the
// page slides up just enough to show it once there is something to tap.
export function NextButton({ advance, disabled, className, fillClassName, children }: {
  advance: ReturnType<typeof useAutoAdvance>;
  disabled?: boolean;
  className?: string;
  fillClassName?: string;
  children: React.ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const wasDisabled = useRef(!!disabled);
  const { runId } = advance;
  useEffect(() => {
    const ready = wasDisabled.current && !disabled;
    wasDisabled.current = !!disabled;
    if (!button.current || (!runId && !ready)) return;
    const tabBar = document.querySelector(".rr-tabbar")?.getBoundingClientRect().top ?? window.innerHeight;
    const hidden = button.current.getBoundingClientRect().bottom + 8 - tabBar;
    if (hidden <= 0) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: hidden, behavior: calm ? "auto" : "smooth" });
  }, [runId, disabled]);

  return (
    <button
      ref={button}
      type="button"
      onClick={advance.press}
      disabled={disabled}
      className={cn(
        "relative h-14 w-full overflow-hidden rounded-[14px] bg-primary text-primary-foreground transition-opacity active:opacity-90 disabled:opacity-40 type-button",
        className,
      )}
    >
      {runId > 0 && (
        // Taps go to the button: the fill is gone by the time a press lifts.
        <span
          key={runId}
          aria-hidden
          className={cn("rr-next-fill pointer-events-none absolute inset-0 bg-black/45", fillClassName)}
          style={{ animationDuration: `${AUTO_ADVANCE_MS}ms` }}
        />
      )}
      <span className="pointer-events-none relative">{children}</span>
    </button>
  );
}
