import { useId } from "react";
import { FairwayTarget } from "@/components/DispersionCircle";
import type { HowToGame } from "@/lib/howTo";

// Pictures for the games: the small one on each game's opening screen
// (`GameIntroArt`) and the three how-to slides (`HowToArt`). Same turf, flag
// and white circle as the scored blocks. Ball flights are drawn like a TV shot
// tracer from behind the golfer: green for a good shot, red for a miss.
//
// `play` (styles.css, `rr-art`): "wait" hides the moving parts, "play" runs
// them once and holds the last frame, "still" is the finished picture.

export type ArtPlay = "wait" | "play" | "still";

const W = 300;
const NAVY = "#0D2D5A";
const GOOD = "#2BE36B";
const BAD = "#FF4A45";
const GOLD = "#E6B84F";
const SHADE = "#0b2a14";

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

function Frame({ label, play, h = 200, top = 0, children }: { label: string; play: ArtPlay; h?: number; top?: number; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border">
      <svg viewBox={`0 ${top} ${W} ${h}`} data-play={play} className="rr-art block h-auto w-full" role="img" aria-label={label}>
        {children}
      </svg>
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

// Bold numbers and labels inside a picture, in the app's heading font
function T({ x, y, size, children, fill = "#ffffff", anchor = "middle", plain }: {
  x: number; y: number; size: number; children: React.ReactNode; fill?: string; anchor?: "start" | "middle" | "end"; plain?: boolean;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fill={fill} fontSize={size} fontWeight={plain ? 600 : 700} style={{ fontFamily: plain ? "var(--font-sans)" : "var(--font-display)" }}>
      {children}
    </text>
  );
}

function Pill({ x, y, w, children }: { x: number; y: number; w: number; children: React.ReactNode }) {
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={22} rx={11} fill={SHADE} fillOpacity={0.6} />
      <T x={x} y={y + 15.5} size={12.5} plain>{children}</T>
    </g>
  );
}

function Flag({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={size * 0.2} ry={size * 0.08} fill={SHADE} opacity={0.6} />
      <line x1={x} y1={y} x2={x} y2={y - size} stroke="#ffffff" strokeWidth={Math.max(1.5, size * 0.06)} strokeLinecap="round" />
      <path d={`M ${x} ${y - size} L ${x + size * 0.6} ${y - size * 0.8} L ${x} ${y - size * 0.6} Z`} fill="#d64545" />
    </g>
  );
}

function Ball({ x, y, r = 5 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <ellipse cx={x + r * 0.2} cy={y + r * 0.85} rx={r} ry={r * 0.4} fill={SHADE} opacity={0.3} />
      <circle cx={x} cy={y} r={r} fill="#ffffff" stroke={SHADE} strokeOpacity={0.25} strokeWidth={0.75} />
    </g>
  );
}

// Centered on x, sitting on y
function Crown({ x, y, w = 22 }: { x: number; y: number; w?: number }) {
  const s = w / 22;
  return (
    <path
      transform={`translate(${x - w / 2} ${y - 15 * s}) scale(${s})`}
      d="M2 15 L0.5 3.5 L6.5 8 L11 0.5 L15.5 8 L21.5 3.5 L20 15 Z"
      fill={GOLD}
      stroke="#8a641c"
      strokeWidth={1}
      strokeLinejoin="round"
    />
  );
}

function Check({ x, y, s = 1, color = "#ffffff" }: { x: number; y: number; s?: number; color?: string }) {
  return <path d={`M ${x - 6 * s} ${y} l ${4.5 * s} ${4.5 * s} l ${8 * s} ${-9 * s}`} fill="none" stroke={color} strokeWidth={2.8 * s} strokeLinecap="round" strokeLinejoin="round" />;
}

function Cross({ x, y, s = 1, color = "#ffffff" }: { x: number; y: number; s?: number; color?: string }) {
  return <path d={`M ${x - 5 * s} ${y - 5 * s} l ${10 * s} ${10 * s} m 0 ${-10 * s} l ${-10 * s} ${10 * s}`} fill="none" stroke={color} strokeWidth={2.8 * s} strokeLinecap="round" />;
}

// Something that pops in after `at` ms
function Pop({ at = 0, children }: { at?: number; children: React.ReactNode }) {
  return <g className="rr-art-pop" style={delay(at)}>{children}</g>;
}

// Thick rounded line with a soft glow, drawn from the ball outward
function Tracer({ d, color = GOOD, at = 0, thin }: { d: string; color?: string; at?: number; thin?: boolean }) {
  const k = thin ? 0.7 : 1;
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {([[13 * k, 0.16, color], [8.5 * k, 0.32, color], [5 * k, 1, color], [1.6 * k, 0.65, "#ffffff"]] as const).map(([w, o, c], i) => (
        <path key={i} d={d} pathLength={1} stroke={c} strokeOpacity={o} strokeWidth={w} className="rr-art-draw" style={delay(at)} />
      ))}
    </g>
  );
}

// ─── Scenes ──────────────────────────────────────────────────────────────────

const HORIZON = 98;

// Standing behind the ball, looking down the range
function RangeView({ children }: { children?: React.ReactNode }) {
  const id = useId().replace(/:/g, "");
  const cx = W / 2;
  return (
    <>
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#3f78ad" />
          <stop offset="100%" stopColor="#c3dfee" />
        </linearGradient>
        <linearGradient id={`turf-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#7cc48f" />
          <stop offset="100%" stopColor="#4c9a63" />
        </linearGradient>
      </defs>
      <rect width={W} height={HORIZON + 2} fill={`url(#sky-${id})`} />
      {/* Trees, two soft rows */}
      {Array.from({ length: 17 }, (_, i) => (
        <circle key={`b${i}`} cx={i * 19 - 2} cy={HORIZON - 3} r={9 + ((i * 5) % 7)} fill="#3f7f52" />
      ))}
      {Array.from({ length: 21 }, (_, i) => (
        <circle key={`f${i}`} cx={i * 15} cy={HORIZON + 1} r={6 + ((i * 3) % 5)} fill="#2f6844" />
      ))}
      <rect y={HORIZON} width={W} height={200 - HORIZON} fill={`url(#turf-${id})`} />
      {/* Mowing stripes, running away from you */}
      {[-5, -3, -1, 1, 3, 5].map((n) => (
        <path key={n} d={`M ${cx + n * 14 - 7} ${HORIZON} L ${cx + n * 14 + 7} ${HORIZON} L ${cx + n * 62 + 31} 200 L ${cx + n * 62 - 31} 200 Z`} fill="#ffffff" opacity={0.07} />
      ))}
      {children}
    </>
  );
}

// A green down the range with its flag
function FarGreen({ x = W / 2, y = 116 }: { x?: number; y?: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={56} ry={10} fill="#a5e0b3" stroke="#ffffff" strokeOpacity={0.8} strokeWidth={1.5} />
      <Flag x={x} y={y - 1} size={30} />
    </g>
  );
}

// Looking down on the green, like the scored block target
function GreenView({ h, r, children }: { h: number; r: number; children?: React.ReactNode }) {
  const id = useId().replace(/:/g, "");
  return (
    <>
      <defs>
        <radialGradient id={`green-${id}`} cx="50%" cy="50%" r="65%">
          <stop offset="0%" stopColor="#7cc48f" />
          <stop offset="100%" stopColor="#4c9a63" />
        </radialGradient>
      </defs>
      <rect width={W} height={h} fill={`url(#green-${id})`} />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={i * 40 - 10} width={20} height={h} fill="#ffffff" opacity={0.05} />
      ))}
      <circle cx={W / 2} cy={h / 2} r={r} fill="#ffffff" fillOpacity={0.22} stroke="#ffffff" strokeWidth={2.5} />
      {children}
    </>
  );
}

// Beside the green: rough up front, the green behind it, the hole on the right
function Greenside({ h, children }: { h: number; children?: React.ReactNode }) {
  const id = useId().replace(/:/g, "");
  return (
    <>
      <defs>
        <linearGradient id={`side-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#4c9a63" />
          <stop offset="100%" stopColor="#3f7f52" />
        </linearGradient>
      </defs>
      <rect width={W} height={h} fill={`url(#side-${id})`} />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={i * 40 - 10} width={20} height={h} fill="#ffffff" opacity={0.04} />
      ))}
      <ellipse cx={192} cy={h * 0.62} rx={98} ry={h * 0.27} fill="#8fd3a0" stroke="#ffffff" strokeOpacity={0.75} strokeWidth={2} />
      {children}
    </>
  );
}

// Navy backdrop for the slides that show what to tap
function Board({ children }: { children: React.ReactNode }) {
  return (
    <>
      <rect width={W} height={200} fill={NAVY} />
      {children}
    </>
  );
}

function Button({ x, y, w, h = 48, on, off, children }: { x: number; y: number; w: number; h?: number; on?: "good" | "bad" | "white"; off?: boolean; children?: React.ReactNode }) {
  const fill = on === "good" ? "#2f7a57" : on === "bad" ? "#c23b36" : on === "white" ? "#ffffff" : "#ffffff";
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill={fill} fillOpacity={on ? 1 : 0.1} stroke="#ffffff" strokeOpacity={on ? 0 : 0.28} strokeWidth={1.25} opacity={off ? 0.6 : 1} />
      {children}
    </g>
  );
}

// ─── Grid Game windows ───────────────────────────────────────────────────────

const WIN = { w: 50, h: 22, gx: 7, gy: 4, left: 68, top: 6 };
const winAt = (n: number) => {
  const col = (n - 1) % 3, row = Math.floor((n - 1) / 3);
  const x = WIN.left + col * (WIN.w + WIN.gx), y = WIN.top + row * (WIN.h + WIN.gy);
  return { x, y, cx: x + WIN.w / 2, cy: y + WIN.h / 2 };
};

// Nine windows floating in the air, numbered like the game screen
function Windows({ on, pop }: { on?: number; pop?: boolean }) {
  return (
    <>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
        const p = winAt(n);
        const lit = n === on;
        const box = (
          <g>
            <rect x={p.x} y={p.y} width={WIN.w} height={WIN.h} rx={6} fill={lit ? NAVY : "#ffffff"} fillOpacity={lit ? 0.9 : 0.26} stroke="#ffffff" strokeWidth={lit ? 2.5 : 1.5} />
            <T x={p.cx} y={p.cy + 6} size={17}>{n}</T>
          </g>
        );
        return pop ? <Pop key={n} at={n * 70}>{box}</Pop> : <g key={n}>{box}</g>;
      })}
    </>
  );
}

// ─── Random Practice shot card ───────────────────────────────────────────────

// Same navy card as the Random Practice screen
function ShotCardArt({ x, y, w, pop }: { x: number; y: number; w: number; pop?: boolean }) {
  const half = (w - 30) / 2;
  const P = pop ? Pop : ({ children }: { at?: number; children: React.ReactNode }) => <>{children}</>;
  return (
    <g>
      <rect x={x} y={y} width={w} height={136} rx={16} fill="#0A1530" stroke="#ffffff" strokeOpacity={0.28} strokeWidth={1.25} />
      <P at={150}><T x={x + w / 2} y={y + 56} size={52}>7 IRON</T></P>
      {[["SHAPE", "Mid Draw", 420], ["DISTANCE", "145 YD", 690]].map(([label, value, at], i) => (
        <g key={label}>
          <rect x={x + 10 + i * (half + 10)} y={y + 74} width={half} height={50} rx={10} fill="#ffffff" fillOpacity={0.08} />
          <T x={x + 10 + i * (half + 10) + half / 2} y={y + 89} size={9} plain fill="#aab4c8">{label}</T>
          <P at={at as number}><T x={x + 10 + i * (half + 10) + half / 2} y={y + 114} size={23}>{value}</T></P>
        </g>
      ))}
    </g>
  );
}

function Player({ x, y, name, w = 84 }: { x: number; y: number; name: string; w?: number }) {
  return (
    <g>
      <rect x={x - w / 2} y={y} width={w} height={30} rx={15} fill="#ffffff" />
      <T x={x} y={y + 21} size={17} fill={NAVY}>{name}</T>
    </g>
  );
}

// ─── Opening screen pictures ─────────────────────────────────────────────────

export function GameIntroArt({ game }: { game: HowToGame }) {
  const H = 150;
  switch (game) {
    case "closest-to-pin":
      return (
        <Frame play="still" h={H} label="Two balls on a green. The closer one wears a crown.">
          <GreenView h={H} r={66}>
            <Flag x={150} y={82} size={34} />
            <Ball x={176} y={90} r={6} />
            <Crown x={176} y={81} />
            <Ball x={104} y={48} r={6} />
          </GreenView>
        </Frame>
      );
    case "up-and-down":
      return (
        <Frame play="still" h={H} label="A chip onto the green, a putt into the hole, and a scorecard with a 2.">
          <Greenside h={H}>
            <Flag x={236} y={92} size={46} />
            <Tracer d="M 40 122 C 58 20, 112 18, 150 98" />
            <Tracer thin d="M 150 98 Q 192 108 234 93" />
            <Ball x={40} y={123} r={6} />
            <ScoreTile x={14} y={12} />
          </Greenside>
        </Frame>
      );
    case "grid":
      return (
        // Extra sky on top, so the How to play pill clears window 3
        <Frame play="still" h={H} top={-30} label="A driving range with nine numbered windows floating in the air.">
          <rect y={-30} width={W} height={31} fill="#3f78ad" />
          <RangeView>
            <Windows />
            <Ball x={150} y={110} r={6} />
          </RangeView>
        </Frame>
      );
    case "fairway":
      return <FairwayTarget width={30} />;
    case "random-solo":
      return (
        <Frame play="still" h={H} label="A shot card: 7 iron, mid draw, 145 yards.">
          <GreenViewPlain h={H} />
          <ShotCardArt x={10} y={7} w={184} />
        </Frame>
      );
    case "random-game":
      return (
        <Frame play="still" h={H} label="One shot card for two players: 7 iron, mid draw, 145 yards.">
          <GreenViewPlain h={H} />
          <g transform="translate(16 7) scale(0.72)">
            <ShotCardArt x={47} y={0} w={200} />
          </g>
          <Player x={72} y={113} name="YOU" />
          <Player x={172} y={113} name="FRIEND" />
        </Frame>
      );
  }
}

function GreenViewPlain({ h }: { h: number }) {
  return (
    <>
      <rect width={W} height={h} fill="#5fae76" />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={i * 40 - 10} width={20} height={h} fill="#ffffff" opacity={0.07} />
      ))}
    </>
  );
}

function ScoreTile({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={46} height={52} rx={8} fill="#ffffff" />
      <path d={`M ${x} ${y + 16} v -8 a 8 8 0 0 1 8 -8 h 30 a 8 8 0 0 1 8 8 v 8 Z`} fill={NAVY} />
      <T x={x + 23} y={y + 12} size={9} plain>PAR 2</T>
      <T x={x + 23} y={y + 44} size={30} fill={NAVY}>2</T>
    </g>
  );
}

// ─── How-to slides ───────────────────────────────────────────────────────────

export function HowToArt({ game, slide, play }: { game: HowToGame; slide: number; play: ArtPlay }) {
  const art = SLIDES[game][slide];
  return <Frame play={play} label={art.label}>{art.draw()}</Frame>;
}

const SLIDES: Record<HowToGame, { label: string; draw: () => React.ReactNode }[]> = {
  "closest-to-pin": [
    {
      label: "Two balls fly at the same flag.",
      draw: () => (
        <RangeView>
          <FarGreen />
          <Tracer d="M 112 182 C 92 60, 98 14, 114 18 S 134 74 138 114" />
          <Tracer d="M 188 182 C 214 50, 206 6, 190 12 S 170 76 168 118" at={650} />
          <Ball x={112} y={184} r={6} />
          <Ball x={188} y={184} r={6} />
        </RangeView>
      ),
    },
    {
      label: "The ball closer to the flag gets a crown.",
      draw: () => (
        <GreenView h={200} r={86}>
          <line x1={150} y1={106} x2={182} y2={118} stroke="#ffffff" strokeWidth={2} strokeDasharray="3 4" />
          <line x1={150} y1={106} x2={90} y2={62} stroke="#ffffff" strokeWidth={2} strokeDasharray="3 4" />
          <Flag x={150} y={106} size={42} />
          <Ball x={90} y={62} r={7} />
          <Ball x={182} y={118} r={7} />
          <Pill x={90} y={76} w={48}>14 ft</Pill>
          <Pill x={182} y={132} w={48}>6 ft</Pill>
          <Pop at={350}><Crown x={182} y={108} w={30} /></Pop>
        </GreenView>
      ),
    },
    {
      label: "Tap who won. The first to five wins the game.",
      draw: () => (
        <Board>
          <T x={150} y={34} size={18}>WHO WON THE ROUND?</T>
          <Button x={18} y={50} w={126} />
          <Button x={156} y={50} w={126}><T x={219} y={81} size={19}>FRIEND WON</T></Button>
          <Pop at={300}><Button x={18} y={50} w={126} on="white" /></Pop>
          <YouWonText />
          <T x={18} y={138} size={17} anchor="start">YOU</T>
          <T x={18} y={174} size={17} anchor="start" fill="#aab4c8">FRIEND</T>
          <Dots y={132} n={4} last={700} />
          <Dots y={168} n={2} />
          <Pop at={1000}><Crown x={264} y={141} w={28} /></Pop>
        </Board>
      ),
    },
  ],
  "up-and-down": [
    {
      label: "One ball drops in the grass near the green.",
      draw: () => (
        <Greenside h={200}>
          <Flag x={226} y={122} size={56} />
          <circle cx={62} cy={150} r={24} fill="#ffffff" fillOpacity={0.2} stroke="#ffffff" strokeWidth={2.5} strokeDasharray="5 5" />
          <g className="rr-art-fall" style={delay(250)}><Ball x={62} y={150} r={8} /></g>
        </Greenside>
      ),
    },
    {
      label: "The ball is chipped onto the green, then putted into the hole.",
      draw: () => (
        <Greenside h={200}>
          <Flag x={232} y={122} size={56} />
          <Tracer d="M 46 164 C 64 26, 118 20, 150 130" />
          <Tracer thin d="M 150 130 Q 192 142 230 123" at={850} />
          <Ball x={46} y={166} r={7} />
          <Pill x={78} y={16} w={56}>1. Chip</Pill>
          <Pill x={192} y={146} w={56}>2. Putt</Pill>
        </Greenside>
      ),
    },
    {
      label: "Four buttons: 1, 2, 3 and 4 or more. The 2 is tapped. That is an up and down.",
      draw: () => (
        <Board>
          <T x={150} y={38} size={18}>HOW MANY SHOTS?</T>
          {["1", "2", "3", "4+"].map((n, i) => (
            <g key={n}>
              <Button x={18 + i * 67} y={56} w={63} h={62} />
              {n !== "2" && <T x={49.5 + i * 67} y={98} size={32}>{n}</T>}
            </g>
          ))}
          <Pop at={300}><Button x={85} y={56} w={63} h={62} on="good" /></Pop>
          <T x={116.5} y={98} size={32}>2</T>
          <Pop at={650}>
            <path d="M 116.5 124 l -7 9 h 14 Z" fill="#2f7a57" />
            <rect x={36} y={132} width={161} height={34} rx={17} fill="#2f7a57" />
            <T x={116.5} y={156} size={21}>UP AND DOWN!</T>
          </Pop>
        </Board>
      ),
    },
  ],
  grid: [
    {
      label: "Nine numbered windows floating in the air over the range.",
      draw: () => (
        <RangeView>
          <Windows pop />
          <Ball x={150} y={182} r={7} />
        </RangeView>
      ),
    },
    {
      label: "Window 3 is called, and the ball flies through it.",
      draw: () => (
        <RangeView>
          <Windows on={3} />
          <Tracer d="M 150 180 C 140 90, 168 20, 207 17 S 258 62 264 112" />
          {/* The number again, so the line never hides it */}
          <g style={{ paintOrder: "stroke" }} stroke={NAVY} strokeWidth={4} strokeLinejoin="round"><T x={winAt(3).cx} y={winAt(3).cy + 6} size={17}>3</T></g>
          <Ball x={150} y={182} r={7} />
          <Pill x={62} y={168} w={92}>I call 3!</Pill>
        </RangeView>
      ),
    },
    {
      label: "The friend misses window 3 and gets the letter R.",
      draw: () => (
        <RangeView>
          <Windows on={3} />
          <Tracer color={BAD} d="M 150 180 C 134 110, 112 74, 92 68 S 52 86 40 116" />
          <Ball x={150} y={182} r={7} />
          <T x={204} y={150} size={14}>FRIEND</T>
          {["R", "A", "T"].map((c, i) => (
            <g key={c}>
              <rect x={182 + i * 34} y={157} width={30} height={34} rx={7} fill="#ffffff" fillOpacity={0.9} />
              <T x={197 + i * 34} y={182} size={24} fill="#b9c2d0">{c}</T>
            </g>
          ))}
          <Pop at={950}>
            <rect x={182} y={157} width={30} height={34} rx={7} fill="#c23b36" />
            <T x={197} y={182} size={24}>R</T>
          </Pop>
        </RangeView>
      ),
    },
  ],
  fairway: [
    {
      label: "Two markers on the range make the edges of the fairway.",
      draw: () => (
        <FairwayView>
          <Pop at={250}><Marker x={106} side="LEFT" /></Pop>
          <Pop at={600}><Marker x={194} side="RIGHT" /></Pop>
          <Ball x={150} y={182} r={7} />
        </FairwayView>
      ),
    },
    {
      label: "The ball lands between the two markers.",
      draw: () => (
        <FairwayView>
          <Marker x={106} />
          <Marker x={194} />
          <Tracer d="M 150 180 C 118 60, 126 10, 142 14 S 160 84 160 128" />
          <Ball x={150} y={182} r={7} />
          <Pop at={900}><Ball x={160} y={128} r={4.5} /></Pop>
        </FairwayView>
      ),
    },
    {
      label: "Tap Hit or Miss after each ball. Seven of nine hit.",
      draw: () => (
        <Board>
          <T x={150} y={36} size={18}>HIT OR MISS?</T>
          <Button x={18} y={52} w={126} />
          <Button x={156} y={52} w={126}><Cross x={190} y={76} s={0.9} color="#ff8d88" /><T x={228} y={83} size={21}>MISS</T></Button>
          <Pop at={300}><Button x={18} y={52} w={126} on="good" /></Pop>
          <Check x={56} y={76} s={0.9} />
          <T x={92} y={83} size={21}>HIT</T>
          {[1, 1, 0, 1, 1, 1, 0, 1, 1].map((hit, i) => {
            const x = 33 + i * 29.2;
            const dot = (
              <g>
                <circle cx={x} cy={130} r={11} fill={hit ? "#2f7a57" : "#c23b36"} />
                {hit ? <Check x={x} y={130} s={0.7} /> : <Cross x={x} y={130} s={0.65} />}
              </g>
            );
            return i === 8 ? <Pop key={i} at={650}>{dot}</Pop> : <g key={i}>{dot}</g>;
          })}
          <T x={150} y={176} size={26}>7 OF 9 HITS</T>
        </Board>
      ),
    },
  ],
  "random-solo": [
    {
      label: "The app picks a shot: 7 iron, mid draw, 145 yards.",
      draw: () => (
        <>
          <GreenViewPlain h={200} />
          <ShotCardArt x={32} y={32} w={236} pop />
        </>
      ),
    },
    {
      label: "The ball curves toward the flag at 145 yards.",
      draw: () => (
        <RangeView>
          <FarGreen />
          <Pill x={218} y={108} w={62}>145 yds</Pill>
          <Tracer d="M 150 180 C 196 70, 204 14, 186 14 S 158 74 154 114" />
          <Ball x={150} y={182} r={7} />
        </RangeView>
      ),
    },
    {
      label: "Tap Yes or No. Seven of ten made is 70 percent.",
      draw: () => (
        <Board>
          <T x={150} y={38} size={18}>DID YOU HIT THE SHOT?</T>
          <YesNo yesAt={300} />
          <T x={18} y={146} size={17} anchor="start">MADE 7 OF 10</T>
          <T x={282} y={147} size={24} anchor="end">70%</T>
          <rect x={18} y={158} width={264} height={12} rx={6} fill="#ffffff" fillOpacity={0.16} />
          <g className="rr-art-grow" style={delay(650)}>
            <rect x={18} y={158} width={185} height={12} rx={6} fill={GOOD} />
          </g>
        </Board>
      ),
    },
  ],
  "random-game": [
    {
      label: "Both players get the same shot card.",
      draw: () => (
        <>
          <GreenViewPlain h={200} />
          <ShotCardArt x={40} y={12} w={220} />
          <Pop at={250}><Player x={98} y={158} name="YOU" w={94} /></Pop>
          <Pop at={500}><Player x={202} y={158} name="FRIEND" w={94} /></Pop>
        </>
      ),
    },
    {
      label: "Each player hits one ball. One is good, one misses.",
      draw: () => (
        <RangeView>
          <FarGreen />
          <Tracer d="M 96 158 C 98 60, 116 12, 132 18 S 146 78 146 114" />
          <Tracer color={BAD} d="M 204 158 C 214 60, 232 20, 246 28 S 268 84 272 128" at={750} />
          <Ball x={96} y={160} r={6} />
          <Ball x={204} y={160} r={6} />
          <Pill x={96} y={172} w={48}>You</Pill>
          <Pill x={204} y={172} w={62}>Friend</Pill>
        </RangeView>
      ),
    },
    {
      label: "You made it and your friend missed, so you get one point.",
      draw: () => (
        <Board>
          {[["YOU", true], ["FRIEND", false]].map(([name, made], i) => (
            <g key={String(name)}>
              <T x={24} y={62 + i * 76} size={23} anchor="start">{name}</T>
              <circle cx={140} cy={54 + i * 76} r={21} fill={made ? "#2f7a57" : "#c23b36"} />
              {made ? <Check x={140} y={54} s={1.3} /> : <Cross x={140} y={130} s={1.2} />}
            </g>
          ))}
          <line x1={24} y1={92} x2={276} y2={92} stroke="#ffffff" strokeOpacity={0.18} />
          <Pop at={350}>
            <rect x={180} y={32} width={96} height={44} rx={22} fill="#ffffff" />
            <T x={228} y={61} size={22} fill={NAVY}>+1 POINT</T>
          </Pop>
          <T x={228} y={138} size={22} fill="#aab4c8">0</T>
        </Board>
      ),
    },
  ],
};

// Sits over the button as it turns white, so the word stays readable
function YouWonText() {
  return (
    <>
      <T x={81} y={81} size={19}>YOU WON</T>
      <Pop at={300}><T x={81} y={81} size={19} fill={NAVY}>YOU WON</T></Pop>
    </>
  );
}

function Dots({ y, n, last }: { y: number; n: number; last?: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <circle key={i} cx={98 + i * 30} cy={y} r={9} fill="#ffffff" fillOpacity={i < n ? 1 : 0.16} />
      ))}
      {last !== undefined && <Pop at={last}><circle cx={98 + n * 30} cy={y} r={9} fill="#ffffff" /></Pop>}
    </>
  );
}

function YesNo({ yesAt }: { yesAt: number }) {
  return (
    <>
      <Button x={18} y={56} w={126} h={56}><Cross x={60} y={84} s={0.9} /><T x={92} y={92} size={23}>NO</T></Button>
      <Button x={156} y={56} w={126} h={56} />
      <Pop at={yesAt}><Button x={156} y={56} w={126} h={56} on="good" /></Pop>
      <Check x={196} y={84} s={0.9} />
      <T x={230} y={92} size={23}>YES</T>
    </>
  );
}

// The builder's fairway from behind the ball: white edges, dashed center
function FairwayView({ children }: { children: React.ReactNode }) {
  return (
    <RangeView>
      <path d={`M 118 ${HORIZON} L 182 ${HORIZON} L 246 200 L 54 200 Z`} fill="#a5e0b3" fillOpacity={0.75} />
      {[0, 1, 2, 3].map((i) => {
        const a = HORIZON + [4, 20, 46, 78][i], b = a + [7, 12, 15, 20][i];
        const e = (y: number) => 32 + ((y - HORIZON) / (200 - HORIZON)) * 64;
        return <path key={i} d={`M ${150 - e(a)} ${a} H ${150 + e(a)} L ${150 + e(b)} ${b} H ${150 - e(b)} Z`} fill="#ffffff" opacity={0.14} />;
      })}
      <path d={`M 118 ${HORIZON} L 54 200 M 182 ${HORIZON} L 246 200`} stroke="#ffffff" strokeWidth={2.5} />
      <line x1={150} y1={HORIZON} x2={150} y2={174} stroke="#ffffff" strokeOpacity={0.6} strokeDasharray="4 5" strokeWidth={1.5} />
      {children}
    </RangeView>
  );
}

// A range marker standing on the edge of the fairway
function Marker({ x, side }: { x: number; side?: string }) {
  return (
    <g>
      <Flag x={x} y={118} size={44} />
      {side && <Pill x={x + (x < 150 ? -44 : 44)} y={122} w={56}>{side === "LEFT" ? "Left" : "Right"}</Pill>}
    </g>
  );
}
