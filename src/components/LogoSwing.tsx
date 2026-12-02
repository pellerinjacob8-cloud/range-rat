// Loading screen logo: the RR fades in, then the tail under it is uncovered
// along its arc like a club swinging through, and the tick marks pop in.
// A golf ball then pops off the end of the tail and flies away.
// The three layers are cut from public/brand/icon-rr.png (white on clear,
// used as masks so one set works in light and dark). About 0.9 seconds.
// Reduced motion shows the finished logo.
// The first open of each day plays the swing at a relaxed pace (about 1.3
// seconds) so it reads as the brand moment; later opens keep the quick one.
const SWING_DAY_KEY = "range-rat:swing-day";

export function isFirstOpenToday(): boolean {
  try {
    const d = new Date();
    const today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (localStorage.getItem(SWING_DAY_KEY) === today) return false;
    localStorage.setItem(SWING_DAY_KEY, today);
    return true;
  } catch {
    return false;
  }
}

export function LogoSwing({ className = "", slow = false }: { className?: string; slow?: boolean }) {
  return (
    <svg
      viewBox="0 0 512 512"
      role="img"
      aria-label="Range Rat"
      overflow="visible"
      className={`rr-swing ${slow ? "rr-swing-slow" : ""} text-[#061A32] dark:text-white ${className}`}
    >
      <defs>
        <mask id="rr-swing-letters" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
          <image href="/brand/swing/rr-letters.png" width="512" height="512" />
        </mask>
        <mask id="rr-swing-tail" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
          <image href="/brand/swing/rr-tail.png" width="512" height="512" />
        </mask>
        <mask id="rr-swing-sweep" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
          <path
            className="rr-swing-path"
            d="M 46 277 C 8 312, 20 385, 120 432 C 200 470, 300 488, 448 430"
            pathLength={1}
            fill="none"
            stroke="#fff"
            strokeWidth={44}
            strokeLinecap="round"
          />
        </mask>
        <mask id="rr-swing-ticks" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
          <image href="/brand/swing/rr-ticks.png" width="512" height="512" />
        </mask>
      </defs>
      <g className="rr-swing-letters">
        <rect width="512" height="512" fill="currentColor" mask="url(#rr-swing-letters)" />
      </g>
      <g mask="url(#rr-swing-sweep)">
        <rect width="512" height="512" fill="currentColor" mask="url(#rr-swing-tail)" />
      </g>
      <g className="rr-swing-ticks">
        <rect width="512" height="512" fill="var(--background)" mask="url(#rr-swing-ticks)" />
      </g>
      <g className="rr-swing-ball">
        <circle cx="456" cy="424" r="17" fill="#fff" stroke="currentColor" strokeWidth="4" />
      </g>
    </svg>
  );
}
