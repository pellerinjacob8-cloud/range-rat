import { useCallback, useEffect, useRef, useState } from "react";

// After a score goes in, the Next button fills left to right and the screen
// moves on by itself. One time for every screen; the fill reads it too.
export const AUTO_ADVANCE_MS = 1000;

// A press this soon after the screen moved on was meant for the last screen.
const LATE_PRESS_MS = 400;

/** Spread on the score buttons' wrapper: tapping there doesn't stop the fill. */
export const KEEP_ADVANCE = { "data-keep-advance": "" };

/**
 * `onNext` is what the Next button does. `start` runs it after the wait, and a
 * tap anywhere but the score buttons stops the wait, leaving Next to tap.
 * `press` is the button's onClick. `runId` is 0 when nothing is filling.
 */
export function useAutoAdvance(onNext: () => void) {
  const latest = useRef(onNext);
  latest.current = onNext;
  const timer = useRef<number | null>(null);
  const movedAt = useRef(0);
  const runs = useRef(0);
  const [runId, setRunId] = useState(0);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setRunId(0);
  }, []);

  const start = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    runs.current += 1;
    setRunId(runs.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setRunId(0);
      movedAt.current = Date.now();
      latest.current();
    }, AUTO_ADVANCE_MS);
  }, []);

  const press = useCallback(() => {
    if (Date.now() - movedAt.current < LATE_PRESS_MS) return;
    cancel();
    latest.current();
  }, [cancel]);

  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  useEffect(() => {
    if (!runId) return;
    const stop = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-keep-advance]")) return;
      cancel();
    };
    // Click as well, for a button pressed from the keyboard.
    document.addEventListener("pointerdown", stop, true);
    document.addEventListener("click", stop, true);
    return () => {
      document.removeEventListener("pointerdown", stop, true);
      document.removeEventListener("click", stop, true);
    };
  }, [runId, cancel]);

  return { runId, start, cancel, press };
}
