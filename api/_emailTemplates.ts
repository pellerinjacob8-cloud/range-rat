import { appUrl, escapeHtml, foundingPitch, renderEmail, type OutgoingEmail, type PitchInfo } from "./_email.js";

// Copy for the app emails. A personal note from Jacob on top, the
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

// verifyLink: set for accounts that still need to verify their email. Verify
// becomes the button and the Quick session a text link under it.
export function welcomeEmail(r: Recipient, pitch: PitchInfo | null, verifyLink: string | null = null): OutgoingEmail {
  const quick = { label: "Start a Quick session", url: quickLink() };
  const { html, text } = renderEmail({
    preheader: "A practice plan built around your bag, ready when you are.",
    intro: [
      hey(r),
      "This is Jacob, I'm the founder and creator of Range Rat. Thanks for signing up. It honestly means a lot.",
      "I built Range Rat to solve a problem I had with my own practice: showing up at the range with a bucket and no plan. The app gives you that plan, built around the clubs in your bag.",
      "The easiest way to start is a Quick session. It's about 30 minutes and tells you what to do with every ball.",
      ...(verifyLink ? ["First, tap the button so I know this is really your email. It keeps your account safe if you ever forget your password."] : []),
    ],
    button: verifyLink ? { label: "Verify my email", url: verifyLink } : quick,
    ...(verifyLink ? { link: quick } : {}),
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

// ─── Verify ───────────────────────────────────────────────────────────────────

// Sent from Resend in the app, and to the new address after a mistyped email
// is fixed. An account email, so no unsubscribe link and no pitch.
export function verifyEmail(r: Recipient, verifyLink: string): OutgoingEmail {
  const { html, text } = renderEmail({
    preheader: "One tap and you're done.",
    intro: [hey(r), "Tap the button to verify your email for Range Rat. The link works for 30 days."],
    button: { label: "Verify my email", url: verifyLink },
    outro: ["If you didn't sign up for Range Rat, you can ignore this."],
    unsubscribe: null,
  });
  return { to: r.email, subject: "Verify your email for Range Rat", html, text, unsubscribe: null };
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
  if (s.rounds + s.simRounds === 0) return "Played a round? Log it on the Stats tab so your practice can follow your game.";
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
    preheader: "A few putts at home still count as practice.",
    intro: [
      hey(r),
      everPracticed
        ? "It's been a couple weeks since your last session, so I wanted to check in."
        : "I noticed you haven't had a chance to try a session yet, so I wanted to check in.",
      "If the range is closed right now, a putting session works on any carpet. The button opens the Putting Green.",
    ],
    button: { label: "Start a putting session", url: `${appUrl()}/practice?open=putting` },
    link: { label: "At the range? Start a Quick session", url: quickLink() },
    outro: ["Is anything getting in the way? Hit reply and tell me. I read every reply."],
    pitch: pitchFor(r, pitch),
    unsubscribe: r.unsubscribe,
  });
  return { to: r.email, subject: "Quick check in from Range Rat", html, text, unsubscribe: r.unsubscribe };
}

// ─── Pro thank you ────────────────────────────────────────────────────────────

// About 3 days after someone goes Pro, once per account. A plain personal
// note with one question and no button, so it reads like Jacob wrote it.
// Never mentions what they did in the app.
export function proThanksEmail(r: Recipient): OutgoingEmail {
  const { html, text } = renderEmail({
    preheader: "A quick thank you, and one question.",
    intro: [
      hey(r),
      "Jacob here, the founder of Range Rat. I wanted to say thank you for going Pro. I'm building this on my own, so every member makes a real difference, and it means a lot that you're one of them.",
      "I have one question for you: what made you upgrade, and what would you want to see next?",
    ],
    outro: ["Even one line helps. Just hit reply. I read every reply."],
    unsubscribe: r.unsubscribe,
  });
  return {
    to: r.email,
    subject: r.firstName ? `Thank you, ${r.firstName}` : "Thank you",
    html, text, unsubscribe: r.unsubscribe,
  };
}

// ─── Day 3 after signup ───────────────────────────────────────────────────────

// The one session the day 3 email links to. Change the link, name and line
// here together when the featured session changes.
export const DAY3_SESSION = {
  url: "https://rangeratapp.com/s/889vu883",
  name: "Wedge Scoring 150 and in",
  line: "You hit wedges to targets from 50 to 150 yards and count how many finish inside a 5 yard circle. It works at the range or on a sim, and it shows fast where your scoring shots stand.",
};

// About 3 days after signup, once per account, free accounts only. A short
// founder intro and one session to try. No pitch, no founding offer, nothing
// about what they did in the app.
export function day3Email(r: Recipient): OutgoingEmail {
  const { html, text } = renderEmail({
    preheader: `One session to try: ${DAY3_SESSION.name}.`,
    intro: [
      hey(r),
      "Jacob here, I'm the founder of Range Rat. I wanted to share one of my favorite sessions to practice with.",
      `It's called ${DAY3_SESSION.name}. ${DAY3_SESSION.line}`,
    ],
    button: { label: "Open the session", url: DAY3_SESSION.url },
    outro: ["If you give it a try, reply with your score. I read every reply."],
    unsubscribe: r.unsubscribe,
  });
  return { to: r.email, subject: "A session to try this week", html, text, unsubscribe: r.unsubscribe };
}
