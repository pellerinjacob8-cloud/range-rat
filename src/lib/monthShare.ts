import { isAbort, loadFonts, loadImage, roundRect, spaced } from "./combineShare";
import { MONTHS, dayKey, dayKinds, monthGrid, simDays, type ActivityEvent, type DayKind } from "./activity";
import { weekKey } from "./freeTaste";

// "Share my month": the golf calendar as a 9:16 story image, drawn on the
// phone. Same colors as the app: green practice, navy played, gold both,
// a white dot for a sim round.

const W = 1080;
const H = 1920;
const NAVY = "#0D2D5A";
const NAVY_DEEP = "#081d3b";
const WHITE = "#ffffff";
const SOFT = "rgba(255,255,255,0.62)";
const CELL: Record<DayKind | "none", string> = {
  practice: "#2f7a57",
  played: NAVY,
  both: "#b8924e",
  none: "#eef1f6",
};

export interface MonthSummary {
  practiceDays: number;
  rounds: number;
  activeWeeks: number;
}

export function monthSummary(events: ActivityEvent[], year: number, month: number): MonthSummary {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
  const inMonth = events.filter((e) => dayKey(e.at).startsWith(prefix));
  return {
    practiceDays: new Set(inMonth.filter((e) => e.kind === "practice").map((e) => dayKey(e.at))).size,
    rounds: inMonth.filter((e) => e.kind === "played").length,
    activeWeeks: new Set(inMonth.map((e) => weekKey(e.at))).size,
  };
}

/** Draw the month card. `streak` is shown for the current month only.
 *  `balls` (balls hit that month) adds a fourth stat when given. */
export async function drawMonthCard(events: ActivityEvent[], year: number, month: number, streak: number | null, balls: number | null = null): Promise<Blob | null> {
  await loadFonts();
  const logo = await loadImage("/brand/logo-white-solid.png");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, NAVY);
  bg.addColorStop(1, NAVY_DEEP);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  if (logo) {
    const h = 130;
    const w = (logo.width / logo.height) * h;
    ctx.drawImage(logo, (W - w) / 2, 100, w, h);
  }

  ctx.fillStyle = SOFT;
  ctx.font = '700 34px "Inter Tight", system-ui, sans-serif';
  spaced(ctx, "MY GOLF MONTH", W / 2, 320, 7);
  ctx.fillStyle = WHITE;
  ctx.font = '700 104px "Barlow Condensed", Impact, sans-serif';
  ctx.fillText(`${MONTHS[month]} ${year}`.toUpperCase(), W / 2, 440);

  // White panel so navy "played" days stand out
  const rows = monthGrid(year, month);
  const px = 90;
  const pw = W - px * 2;
  const pad = 50;
  const gap = 16;
  const cell = (pw - pad * 2 - gap * 6) / 7;
  const gridTop = 520 + pad + 50;
  const gridH = rows.length * cell + (rows.length - 1) * gap;
  const ph = pad + 50 + gridH + 40 + 40 + pad;
  ctx.fillStyle = WHITE;
  roundRect(ctx, px, 520, pw, ph, 44);
  ctx.fill();

  ctx.fillStyle = "#8a8f98";
  ctx.font = '700 26px "Inter Tight", system-ui, sans-serif';
  ["M", "T", "W", "T", "F", "S", "S"].forEach((d, i) => {
    ctx.fillText(d, px + pad + i * (cell + gap) + cell / 2, 520 + pad + 26);
  });

  const kinds = dayKinds(events);
  const sims = simDays(events);
  const today = dayKey();
  rows.forEach((row, r) => {
    row.forEach((c, i) => {
      if (!c) return;
      const x = px + pad + i * (cell + gap);
      const y = gridTop + r * (cell + gap);
      const kind = kinds.get(c.key);
      ctx.globalAlpha = c.key > today ? 0.4 : 1;
      ctx.fillStyle = CELL[kind ?? "none"];
      roundRect(ctx, x, y, cell, cell, 20);
      ctx.fill();
      ctx.fillStyle = kind ? WHITE : "#8a8f98";
      ctx.font = '600 34px "Inter Tight", system-ui, sans-serif';
      ctx.fillText(String(c.date), x + cell / 2, y + cell / 2 + 12);
      if (sims.has(c.key)) {
        ctx.fillStyle = WHITE;
        ctx.beginPath();
        ctx.arc(x + cell - 16, y + 16, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  });

  // Legend
  const legend: [string, string][] = [["Practice", CELL.practice], ["Played", CELL.played], ["Both", CELL.both]];
  ctx.font = '600 28px "Inter Tight", system-ui, sans-serif';
  ctx.textAlign = "left";
  const items = legend.map(([label]) => 28 + 12 + ctx.measureText(label).width);
  const total = items.reduce((a, b) => a + b, 0) + 40 * (items.length - 1);
  let lx = (W - total) / 2;
  const ly = gridTop + gridH + 50;
  legend.forEach(([label, color], i) => {
    ctx.fillStyle = color;
    roundRect(ctx, lx, ly, 28, 28, 7);
    ctx.fill();
    ctx.fillStyle = "#5b6170";
    ctx.fillText(label, lx + 40, ly + 24);
    lx += items[i] + 40;
  });
  ctx.textAlign = "center";

  // Small descriptors under the panel
  const s = monthSummary(events, year, month);
  const stats: [number, string][] = [
    streak !== null ? [streak, "week streak"] : [s.activeWeeks, s.activeWeeks === 1 ? "active week" : "active weeks"],
    [s.practiceDays, s.practiceDays === 1 ? "practice day" : "practice days"],
    [s.rounds, s.rounds === 1 ? "round played" : "rounds played"],
    ...(balls !== null ? [[balls, balls === 1 ? "ball hit" : "balls hit"] as [number, string]] : []),
  ];
  const sy = 520 + ph + 150;
  // Three stats 300 apart; four fit at 240 with slightly smaller numbers
  const statGap = stats.length === 4 ? 240 : 300;
  stats.forEach(([value, label], i) => {
    const cx = W / 2 + (i - (stats.length - 1) / 2) * statGap;
    ctx.fillStyle = WHITE;
    ctx.font = stats.length === 4 ? '700 100px "Barlow Condensed", Impact, sans-serif' : '700 120px "Barlow Condensed", Impact, sans-serif';
    ctx.fillText(value.toLocaleString("en-US"), cx, sy);
    ctx.fillStyle = SOFT;
    ctx.font = '600 30px "Inter Tight", system-ui, sans-serif';
    ctx.fillText(label, cx, sy + 50);
  });

  ctx.fillStyle = SOFT;
  ctx.font = '600 38px "Inter Tight", system-ui, sans-serif';
  ctx.fillText("rangeratapp.com", W / 2, H - 110);

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

export type MonthShareResult = "shared" | "downloaded" | "cancelled" | "failed";

/**
 * Share the image through the phone's share sheet, or download it where
 * file sharing isn't supported (most desktops). Draw the card first:
 * Safari only opens the share sheet straight from a tap.
 */
export async function shareMonthCard(card: Blob, year: number, month: number): Promise<MonthShareResult> {
  const name = `range-rat-${MONTHS[month].toLowerCase()}-${year}.png`;
  const file = new File([card], name, { type: "image/png" });
  try {
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: `My golf month on Range Rat. rangeratapp.com` });
      return "shared";
    }
  } catch (e) {
    if (isAbort(e)) return "cancelled";
  }
  try {
    const url = URL.createObjectURL(card);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return "downloaded";
  } catch {
    return "failed";
  }
}
