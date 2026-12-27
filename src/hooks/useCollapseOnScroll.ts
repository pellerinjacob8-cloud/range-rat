import { useCallback, useEffect, useRef, useState } from "react";

const DOWN_PX = 100; // scrolled down this far: collapse
const UP_PX = 10;   // scrolled up this far: expand (a little slack for a resting thumb)
const TOP_PX = 8;   // at the top: always expanded
const SETTLE_MS = 400; // a new screen can jump to its saved scroll position

// True once the page has scrolled down a bit, false again on any scroll up, at
// the top, or on a new screen (`screen` changes). Paused: stays as it is.
// Screens too short to scroll never collapse. Returns [collapsed, expand].
export function useCollapseOnScroll(screen: string, paused: boolean): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  const state = useRef({ collapsed: false, anchor: 0 });

  const set = useCallback((next: boolean, y: number) => {
    state.current = { collapsed: next, anchor: y };
    setCollapsed(next);
  }, []);

  useEffect(() => set(false, window.scrollY), [screen, set]);

  useEffect(() => {
    if (paused) return;
    const readyAt = performance.now() + SETTLE_MS;
    const position = () => {
      // iPhone lets the page bounce past both ends, which is not a scroll.
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.max(0, Math.min(window.scrollY, max));
    };
    state.current.anchor = position();
    const onScroll = () => {
      const s = state.current;
      const y = position();
      if (y <= TOP_PX) {
        if (s.collapsed) set(false, y);
        else s.anchor = y;
      } else if (performance.now() < readyAt) {
        s.anchor = y;
      } else if (s.collapsed) {
        s.anchor = Math.max(s.anchor, y);
        if (s.anchor - y > UP_PX) set(false, y);
      } else {
        s.anchor = Math.min(s.anchor, y);
        if (y - s.anchor > DOWN_PX) set(true, y);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [screen, paused, set]);

  const expand = useCallback(() => set(false, window.scrollY), [set]);
  return [collapsed, expand];
}
