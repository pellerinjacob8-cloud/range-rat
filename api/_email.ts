import { createHmac, timingSafeEqual } from "crypto";
import { getStripe } from "./_config.js";
import { getFoundingOffer } from "./_founding.js";

// Shared pieces for the app emails (welcome, verify, weekly recap, practice nudge).
// Sent through Resend from the already verified send.rangeratapp.com domain.
//
// Env vars (server-only, never prefix with VITE_):
//   RESEND_API_KEY             already used for transactional email
//   EMAIL_UNSUBSCRIBE_SECRET   any long random string; signs unsubscribe and
//                              verify links

export const EMAIL_FROM = "Jacob at Range Rat <hello@send.rangeratapp.com>";
export const EMAIL_REPLY_TO = "support@rangeratapp.com";

export function appUrl(): string {
  return (process.env.VITE_APP_URL || "https://www.rangeratapp.com").replace(/\/$/, "");
}

export function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// ─── Founding member pitch ────────────────────────────────────────────────────

// Free users only. Switches itself off at midnight Eastern on Jan 1, 2027.
// To remove it sooner, set this to a past date (or delete foundingPitch).
export const FOUNDING_PITCH_ENDS = Date.parse("2027-01-01T05:00:00Z");

export interface PitchInfo {
  priceCents: number;
  spotsLeft: number | null;
}

// Live offer from Stripe, or null when it's closed, past the end date, or
// Stripe isn't configured. A failed lookup just leaves the pitch out.
export async function loadPitch(): Promise<PitchInfo | null> {
  if (Date.now() >= FOUNDING_PITCH_ENDS || !process.env.STRIPE_SECRET_KEY) return null;
  try {
    const offer = await getFoundingOffer(getStripe());
    if (!offer.open || !offer.priceCents) return null;
    return { priceCents: offer.priceCents, spotsLeft: offer.spotsLeft ?? null };
  } catch {
    return null;
  }
}

export function foundingPitch(info: PitchInfo | null): { html: string; text: string } {
  if (!info || Date.now() >= FOUNDING_PITCH_ENDS) return { html: "", text: "" };
  const price = `$${(info.priceCents / 100).toFixed(2)}`;
  const spots = info.spotsLeft != null
    ? `There are only ${info.spotsLeft} founding spot${info.spotsLeft === 1 ? "" : "s"} left, and the offer ends Dec 31.`
    : "Spots are limited, and the offer ends Dec 31.";
  const line = `P.S. Range Rat Pro is normally $4.99 a month. Founding members get it for ${price} a month for their first year. ${spots} It's there if you ever want it.`;
  const link = `${appUrl()}/upgrade`;
  return {
    html: `
<tr><td style="padding: 8px 28px 4px;">
  <div style="border-top: 1px solid #e6e1d6; padding-top: 18px; font-size: 14px; line-height: 1.6; color: #5b6472;">
    ${escapeHtml(line)}
    <a href="${link}" style="color: #9c7a39; font-weight: 600;">See founding membership</a>
  </div>
</td></tr>`,
    text: `\n\n${line}\nSee founding membership: ${link}`,
  };
}

// ─── Unsubscribe links ────────────────────────────────────────────────────────

function unsubscribeSecret(): string | null {
  const s = process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim();
  return s ? s : null;
}

export function unsubscribeToken(userId: string): string | null {
  const secret = unsubscribeSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`unsubscribe:${userId}`).digest("base64url");
}

export function tokenMatches(userId: string, token: string): boolean {
  const expected = unsubscribeToken(userId);
  if (!expected) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unsubscribeUrl(userId: string): string | null {
  const token = unsubscribeToken(userId);
  if (!token) return null;
  return `${appUrl()}/api/email-unsubscribe?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}`;
}

// ─── Verify links ─────────────────────────────────────────────────────────────

const VERIFY_DAYS = 30;

// Signed over the address too, so fixing a mistyped email ends older links.
function verifyToken(userId: string, email: string, expires: string): string | null {
  const secret = unsubscribeSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`verify:${userId}:${email.toLowerCase()}:${expires}`).digest("base64url");
}

export function verifyUrl(userId: string, email: string): string | null {
  const expires = String(Date.now() + VERIFY_DAYS * 24 * 60 * 60 * 1000);
  const token = verifyToken(userId, email, expires);
  if (!token) return null;
  return `${appUrl()}/api/verify-email?u=${encodeURIComponent(userId)}&x=${expires}&t=${encodeURIComponent(token)}`;
}

export function verifyTokenMatches(userId: string, email: string, expires: string, token: string): boolean {
  if (!/^\d{13}$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = verifyToken(userId, email, expires);
  if (!expected) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export interface EmailParts {
  preheader: string;
  // Personal note from Jacob, one string per paragraph (plain text).
  intro: string[];
  // Optional company voice block between the note and the button (HTML + text).
  body?: { html: string; text: string };
  // Optional: a personal note (Pro thank you) reads better without one.
  button?: { label: string; url: string };
  // Optional quieter text link under the button.
  link?: { label: string; url: string };
  // Personal sign off, one string per paragraph (plain text), before "Jacob".
  outro: string[];
  pitch?: { html: string; text: string };
  unsubscribe: string | null;
}

const P = "margin: 0 0 14px; font-size: 16px; line-height: 1.6; color: #1f2a37;";

export function renderEmail(parts: EmailParts): { html: string; text: string } {
  const app = appUrl();
  const intro = parts.intro.map((p) => `<p style="${P}">${escapeHtml(p)}</p>`).join("");
  const outro = parts.outro.map((p) => `<p style="${P}">${escapeHtml(p)}</p>`).join("");
  const footerLinks = [
    parts.unsubscribe ? `<a href="${parts.unsubscribe}" style="color: #8a919c;">Unsubscribe</a>` : null,
    `<a href="${app}/profile" style="color: #8a919c;">Email settings</a>`,
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin: 0; padding: 0; background: #f4f1ea;">
<span style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${escapeHtml(parts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: #f4f1ea;">
<tr><td align="center" style="padding: 24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 560px; background: #ffffff; border-radius: 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
<tr><td style="padding: 22px 28px 6px; font-size: 13px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: #0D2D5A;">Range Rat</td></tr>
<tr><td style="padding: 14px 28px 0;">${intro}</td></tr>
${parts.body ? `<tr><td style="padding: 4px 28px 0;">${parts.body.html}</td></tr>` : ""}
${parts.button ? `<tr><td style="padding: 10px 28px 22px;">
  <a href="${parts.button.url}" style="display: inline-block; background: #0D2D5A; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 16px; padding: 14px 24px; border-radius: 12px;">${escapeHtml(parts.button.label)}</a>${parts.link ? `
  <p style="margin: 14px 0 0; font-size: 15px;"><a href="${parts.link.url}" style="color: #0D2D5A; font-weight: 600;">${escapeHtml(parts.link.label)}</a></p>` : ""}
</td></tr>` : ""}
<tr><td style="padding: 0 28px 10px;">${outro}<p style="${P}">Jacob</p></td></tr>
${parts.pitch?.html ?? ""}
<tr><td style="padding: 18px 28px 24px; font-size: 12px; line-height: 1.6; color: #8a919c;">
  You're getting this because you have a Range Rat account.<br>${footerLinks}
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  const text = [
    ...parts.intro,
    parts.body?.text ?? "",
    parts.button ? `${parts.button.label}: ${parts.button.url}` : "",
    parts.link ? `${parts.link.label}: ${parts.link.url}` : "",
    ...parts.outro,
    "Jacob",
  ].filter(Boolean).join("\n\n")
    + (parts.pitch?.text ?? "")
    + `\n\n---\nYou're getting this because you have a Range Rat account.`
    + (parts.unsubscribe ? `\nUnsubscribe: ${parts.unsubscribe}` : "")
    + `\nEmail settings: ${app}/profile`;

  return { html, text };
}

// ─── Sending ──────────────────────────────────────────────────────────────────

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribe: string | null;
}

function toResend(e: OutgoingEmail) {
  return {
    from: EMAIL_FROM,
    to: e.to,
    reply_to: EMAIL_REPLY_TO,
    subject: e.subject,
    html: e.html,
    text: e.text,
    ...(e.unsubscribe
      ? { headers: { "List-Unsubscribe": `<${e.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
      : {}),
  };
}

export async function sendEmail(e: OutgoingEmail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(toResend(e)),
  });
  if (!res.ok) console.error("Resend error:", await res.json().catch(() => ({})));
  return res.ok;
}

// Resend's batch endpoint takes up to 100 emails per call, which keeps the
// daily job well under the API rate limit. Returns how many were accepted.
export async function sendBatch(emails: OutgoingEmail[]): Promise<number> {
  const key = process.env.RESEND_API_KEY;
  if (!key || emails.length === 0) return 0;
  let sent = 0;
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100);
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(chunk.map(toResend)),
    });
    if (res.ok) sent += chunk.length;
    else console.error("Resend batch error:", await res.json().catch(() => ({})));
    if (i + 100 < emails.length) await new Promise((r) => setTimeout(r, 600));
  }
  return sent;
}
