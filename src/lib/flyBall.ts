// A small golf ball that arcs from one element to another, lands with a
// couple of bounces, and calls onLand at touchdown. Uses the Web Animations API, so
// nothing re-renders while it flies. With reduced motion (or no animation
// support) it lands right away.

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function flyBall(from: DOMRect | null, to: HTMLElement | null, onLand: () => void) {
  if (!from || !to || prefersReducedMotion() || typeof document.body.animate !== "function") {
    onLand();
    return;
  }
  const end = to.getBoundingClientRect();
  const size = 16;
  const x0 = from.left + from.width / 2 - size / 2;
  const y0 = from.top + from.height / 2 - size / 2;
  const x1 = end.left + 12 - size / 2;
  const y1 = end.top + end.height / 2 - size / 2;
  const peak = Math.min(220, Math.max(90, Math.abs(y1 - y0) * 0.35)); // arc height

  const ball = document.createElement("div");
  ball.setAttribute("aria-hidden", "true");
  Object.assign(ball.style, {
    position: "fixed",
    left: "0px",
    top: "0px",
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: "50%",
    background: "radial-gradient(circle at 35% 30%, #ffffff 0%, #f1f1f1 45%, #c9c9c9 100%)",
    boxShadow: "0 2px 5px rgba(0,0,0,0.3), inset -1px -2px 3px rgba(0,0,0,0.12)",
    zIndex: "9999",
    pointerEvents: "none",
  });
  document.body.appendChild(ball);

  // Flight: a parabola sampled into keyframes, 70% of the time.
  const frames: Keyframe[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t - peak * 4 * t * (1 - t);
    const s = 1 + 0.35 * Math.sin(Math.PI * t); // looks closer at the top of the arc
    frames.push({ transform: `translate(${x}px, ${y}px) scale(${s})`, offset: t * 0.7 });
  }
  // Landing: squash, two small bounces, settle.
  const at = (dy: number, sx = 1, sy = 1) => `translate(${x1}px, ${y1 - dy}px) scale(${sx}, ${sy})`;
  frames.push(
    { transform: at(0, 1.25, 0.75), offset: 0.74 },
    { transform: at(12), offset: 0.82 },
    { transform: at(0, 1.12, 0.88), offset: 0.88 },
    { transform: at(4), offset: 0.93 },
    { transform: at(0), offset: 0.97, opacity: 1 },
    { transform: at(0, 0.6, 0.6), offset: 1, opacity: 0 },
  );

  // onLand fires at first touchdown so the counter ticks as the ball hits it.
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    onLand();
  };
  const duration = 900;
  const anim = ball.animate(frames, { duration, easing: "linear", fill: "forwards" });
  window.setTimeout(land, duration * 0.74);
  const cleanup = () => { ball.remove(); land(); };
  anim.onfinish = cleanup;
  anim.oncancel = cleanup;
  window.setTimeout(cleanup, 1600); // never leave a ball behind
}
