import { appUrl, escapeHtml, foundingPitch, renderEmail, type OutgoingEmail, type PitchInfo } from "./_email.js";

// Copy for the three app emails. A personal note from Jacob on top, the
// stats in a plainer company voice, one button into the app. No em dashes.

export interface Recipient {
  userId: string;
  email: string;
  firstName: string;
  isPro: boolean;
  unsubscribe: string | null;
}

function hey(r: Recipient): string {
  return r.firstName ? `Hey ${r.firstName},` : "Hey there,";
}

function pitchFor(r: Recipient, pitch: PitchInfo | null) {
  return r.isPro ? undefined : foundingPitch(pitch);
}

// Quick start: the app builds a Standard Quick session from their bag on tap.
const quickLink = () => `${appUrl()}/practice?start=quick`;

// ─── Welcome ──────────────────────────────────────────────────────────────────

export function welcomeEmail(r: Recipient, pitch: PitchInfo | null): OutgoingEmail {
  const { html, text } = renderEmail({
    preheader: "A practice plan built around your bag, ready when you are.",
    intro: [
      hey(r),
      "This is Jacob, I'm the founder and creator of Range Rat. Thanks for signing up. It honestly means a lot.",
      "I built Range Rat to solve a problem I had with my own practice: showing up at the range with a bucket and no plan. The app gives you that plan, built around the clubs in your bag.",
      "The easiest way to start is a Quick session. It's about 30 minutes and tells you what to do with every ball.",
    ],
    button: { label: "Start a Quick session", url: quickLink() },
    outro: [
      "One question: what are you working on in your game right now? Just hit reply. I read every reply, and since I'm the one building it, there's a good chance what you say ends up in the app.",
    ],
    pitch: pitchFor(r, pitch),
    unsubscribe: r.unsubscribe,
  });
  return {
    to: r.email,
    subject: r.firstName ? `Welcome to Range Rat, ${r.firstName}` : "Welcome to Range Rat",
    html, text, unsubscribe: r.unsubscribe,
  };
}

// ─── Weekly recap ─────────────────────────────────────────────────────────────

export interface WeekStats {
  balls: number;
  sessions: number;
  range: number;
  putting: number;
  chipping: number;
  tests: number;
  bestTest: { name: string; percent: number } | null;
  combines: number;
  rounds: number;    // course rounds played this week
  simRounds: number; // simulator rounds played this week
  streak: number;    // weekly streak, counting this week
  lastWeekBalls: number;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function ballsVsLastWeek(s: WeekStats): string | null {
  if (s.balls === 0 && s.lastWeekBalls === 0) return null;
  const diff = s.balls - s.lastWeekBalls;
  if (s.lastWeekBalls === 0) return "none last week";
  if (diff === 0) return "same as last week";
  return diff > 0 ? `up ${diff} from last week` : `down ${-diff} from last week`;
}

export function recapTip(s: WeekStats): string {
  if (s.tests === 0) return "Take a consistency test on the Test tab to see if your practice is sticking.";
  if (s.putting + s.chipping === 0) return "Add a putting or chipping session. It's one of the quickest ways to save strokes.";
  if (s.rounds + s.simRounds === 0) return "Played a round? Log it on your Profile so your practice can follow your game.";
  return "You covered a lot this week. Keep it going with another range session.";
}

export function recapEmail(r: Recipient, s: WeekStats, pitch: PitchInfo | null): OutgoingEmail {
  const rows: [string, string][] = [];
  if (s.balls > 0) {
    const vs = ballsVsLastWeek(s);
    rows.push(["Balls hit", `${s.balls}${vs ? ` (${vs})` : ""}`]);
  }
  if (s.sessions > 0) {
    const parts = [
      s.range ? plural(s.range, "range") : null,
      s.putting ? plural(s.putting, "putting") : null,
      s.chipping ? plural(s.chipping, "chipping") : null,
    ].filter(Boolean).join(", ");
    rows.push(["Sessions", `${s.sessions}${parts ? ` (${parts})` : ""}`]);
  }
  if (s.tests > 0) {
    rows.push(["Tests", s.bestTest ? `${s.tests} (best: ${s.bestTest.name} ${s.bestTest.percent}%)` : String(s.tests)]);
  }
  if (s.combines > 0) rows.push(["Combines", String(s.combines)]);
  if (s.rounds > 0) rows.push(["Rounds", String(s.rounds)]);
  if (s.simRounds > 0) rows.push(["Sim rounds", String(s.simRounds)]);
  if (s.streak > 0) rows.push(["Weekly streak", plural(s.streak, "week")]);

  const tip = recapTip(s);
  const card = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: #f7f5f0; border-radius: 12px; margin: 0 0 16px;">
  <tr><td colspan="2" style="padding: 14px 16px 6px; font-size: 12px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #9c7a39;">This week</td></tr>
  ${rows.map(([k, v]) => `<tr>
    <td style="padding: 6px 16px; font-size: 15px; color: #5b6472;">${escapeHtml(k)}</td>
    <td style="padding: 6px 16px; font-size: 15px; font-weight: 700; color: #0D2D5A; text-align: right;">${escapeHtml(v)}</td>
  </tr>`).join("")}
  <tr><td colspan="2" style="padding: 10px 16px 14px; font-size: 14px; line-height: 1.5; color: #1f2a37;"><strong>Next week:</strong> ${escapeHtml(tip)}</td></tr>
</table>`;
  const cardText = ["This week:", ...rows.map(([k, v]) => `${k}: ${v}`), "", `Next week: ${tip}`].join("\n");

  const { html, text } = renderEmail({
    preheader: s.balls > 0 ? `${s.balls} balls this week. Here's your recap.` : "Here's your week at Range Rat.",
    intro: [hey(r), "Nice work this week. Here's what you put in."],
    body: { html: card, text: cardText },
    button: { label: "Plan next week's session", url: `${appUrl()}/practice` },
    outro: ["Got a question or an idea? Just reply. I read every one."],
    pitch: pitchFor(r, pitch),
    unsubscribe: r.unsubscribe,
  });

  const subjectParts = [
    s.balls > 0 ? `${s.balls} balls` : null,
    s.sessions > 0 ? plural(s.sessions, "session") : null,
    s.sessions === 0 && s.tests > 0 ? plural(s.tests, "test") : null,
    s.sessions === 0 && s.tests === 0 && s.rounds > 0 ? plural(s.rounds, "round") : null,
    s.sessions === 0 && s.tests === 0 && s.rounds === 0 && s.simRounds > 0 ? plural(s.simRounds, "sim round") : null,
  ].filter(Boolean);
  return {
    to: r.email,
    subject: subjectParts.length ? `Your week: ${subjectParts.join(", ")}` : "Your week at Range Rat",
    html, text, unsubscribe: r.unsubscribe,
  };
}

// ─── Practice nudge ───────────────────────────────────────────────────────────

export function nudgeEmail(r: Recipient, everPracticed: boolean, pitch: PitchInfo | null): OutgoingEmail {
  const { html, text } = renderEmail({
    preheader: "A Quick session is ready whenever you are.",
    intro: [
      hey(r),
      everPracticed
        ? "It's been a couple weeks since your last session, so I wanted to check in."
        : "I noticed you haven't had a chance to try a session yet, so I wanted to check in.",
      "If the range is closed where you are (it is here in Maine), a putting session works on any carpet.",
      "When you're ready, this button opens a Quick session ready to go.",
    ],
    button: { label: "Start a Quick session", url: quickLink() },
    outro: ["Is anything getting in the way? Hit reply and tell me. I read every reply."],
    pitch: pitchFor(r, pitch),
    unsubscribe: r.unsubscribe,
  });
  return { to: r.email, subject: "Quick check in from Range Rat", html, text, unsubscribe: r.unsubscribe };
}
