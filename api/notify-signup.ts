import type { IncomingMessage, ServerResponse } from "http";
import { timingSafeEqual } from "crypto";
import { ensureSentry, Sentry } from "./_sentry.js";
import type { User } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "./_config.js";
import { loadPitch, sendEmail, unsubscribeUrl, verifyUrl } from "./_email.js";
import { welcomeEmail } from "./_emailTemplates.js";
import { googleFirstName, googleProvedEmail } from "./_google.js";

// Three ways in, one founder email per signup (tracked by signup_notified_at):
// 1. Supabase Database Webhook on INSERT into public.profiles. A trigger on
//    auth.users inserts the row at account creation, before the golfer has
//    given a name, so this sends nothing. Until
//    supabase-migration-signup-notify.sql runs it sends the founder email.
// 2. The app, right after signup finishes (Authorization: Bearer <user token>).
//    Sends the golfer's welcome email with their first name (once, tracked by
//    welcome_sent_at) and the founder email with name, email and Free or Pro.
// 3. A Supabase pg_cron job every 10 minutes (POST ?sweep=1). Any signup
//    still not reported 30 minutes after account creation gets both emails
//    with whatever is saved by then, so every signup is welcomed and reported.
//    Safe to call by anyone: each email goes out once per signup.
//
// Env vars (server-only, never prefix with VITE_):
//   SIGNUP_WEBHOOK_SECRET  shared secret, sent by the webhook as x-webhook-secret
//   SIGNUP_NOTIFY_EMAIL    where the notification goes
//   RESEND_API_KEY         already used for transactional email

const MAX_BODY_BYTES = 16384;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) { req.destroy(); reject(new Error("Body too large")); return; }
      body += chunk.toString();
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();
  res.setHeader("Content-Type", "application/json");

  if (req.method !== "POST") {
    res.writeHead(405);
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const secret = process.env.SIGNUP_WEBHOOK_SECRET;
  const notifyEmail = process.env.SIGNUP_NOTIFY_EMAIL;
  const resendKey = process.env.RESEND_API_KEY;
  if (!secret || !notifyEmail || !resendKey) {
    console.error("notify-signup misconfigured: need SIGNUP_WEBHOOK_SECRET, SIGNUP_NOTIFY_EMAIL, RESEND_API_KEY");
    res.writeHead(503);
    res.end(JSON.stringify({ error: "Server configuration error" }));
    return;
  }

  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.searchParams.get("sweep") === "1") {
    try {
      const sent = await sweepUnreported(getSupabaseAdmin(), notifyEmail, resendKey);
      res.writeHead(200);
      res.end(JSON.stringify({ sent }));
    } catch (err) {
      Sentry.captureException(err);
      console.error("notify-signup sweep error:", err);
      res.writeHead(500);
      res.end(JSON.stringify({ error: "Internal server error" }));
    }
    return;
  }

  const provided = req.headers["x-webhook-secret"];
  if (typeof provided !== "string") {
    await handleNameSaved(req, res, notifyEmail, resendKey);
    return;
  }
  if (!secretMatches(provided, secret)) {
    res.writeHead(401);
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  try {
    const payload = JSON.parse((await readBody(req)) || "{}");
    const record = payload.record ?? {};
    if (payload.type !== "INSERT" || payload.table !== "profiles" || !record.id) {
      // Acknowledge so Supabase doesn't retry events we don't care about.
      res.writeHead(200);
      res.end(JSON.stringify({ ignored: true }));
      return;
    }

    const supabase = getSupabaseAdmin();
    // Both emails wait for the name step or the 30 minute sweep.
    // Before the migration adds signup_notified_at, send it now as before.
    const { error: colError } = await supabase.from("profiles").select("signup_notified_at").limit(1);
    let ok = true;
    if (colError) {
      // profiles has no email column; it lives in auth.users.
      const { data: userData } = await supabase.auth.admin.getUserById(record.id);
      ok = await sendFounderEmail(supabase, notifyEmail, resendKey, record, userData?.user?.email ?? null);
    }

    if (!ok) {
      res.writeHead(502);
      res.end(JSON.stringify({ error: "Failed to send notification" }));
      return;
    }

    res.writeHead(200);
    res.end(JSON.stringify({ success: true }));
  } catch (err: any) {
    Sentry.captureException(err);
    console.error("notify-signup error:", err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}

type Admin = ReturnType<typeof getSupabaseAdmin>;
type SignupRecord = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  handedness?: string | null;
  handicap?: number | null;
  is_pro?: boolean | null;
};

const PROFILE_COLS = "id, first_name, last_name, handedness, handicap, is_pro";
const SWEEP_AFTER_MS = 30 * 60 * 1000;

// Called by the app right after the name step. Identity comes only from the
// verified JWT. Always answers 200 for a valid user so the app never waits on it.
async function handleNameSaved(req: IncomingMessage, res: ServerResponse, notifyEmail: string, resendKey: string) {
  const token = String(req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  if (!token) {
    res.writeHead(401);
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }
  try {
    const supabase = getSupabaseAdmin();
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    const sent = await reportSignup(supabase, notifyEmail, resendKey, user);
    res.writeHead(200);
    res.end(JSON.stringify({ sent }));
  } catch (err) {
    Sentry.captureException(err);
    console.error("notify-signup name step error:", err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}

// Claims the signup (sets signup_notified_at only if still empty) so the name
// step and the sweep can never both send, then sends the welcome and founder
// emails. If the founder email fails the claim is released so the next sweep
// tries again. The welcome is never sent twice, see sendWelcome.
async function reportSignup(supabase: Admin, notifyEmail: string, resendKey: string, user: User): Promise<boolean> {
  const { data, error } = await supabase
    .from("profiles")
    .update({ signup_notified_at: new Date().toISOString() })
    .eq("id", user.id)
    .is("signup_notified_at", null)
    .select(PROFILE_COLS)
    .maybeSingle();
  if (error || !data) return false;

  const record = data as SignupRecord;
  // Runs alongside the founder email and never fails it
  const welcome = sendWelcome(supabase, record, user)
    .catch((err) => { Sentry.captureException(err); console.error("Welcome email error:", err); });
  const ok = await sendFounderEmail(supabase, notifyEmail, resendKey, record, user.email ?? null);
  await welcome;
  if (!ok) {
    await supabase.from("profiles").update({ signup_notified_at: null }).eq("id", user.id);
  }
  return ok;
}

async function sweepUnreported(supabase: Admin, notifyEmail: string, resendKey: string): Promise<number> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .is("signup_notified_at", null)
    .limit(25);
  if (error || !data?.length) return 0;

  let sent = 0;
  for (const row of data as { id: string }[]) {
    const { data: userData } = await supabase.auth.admin.getUserById(row.id);
    const user = userData?.user;
    if (!user) continue;
    if (Date.now() - new Date(user.created_at).getTime() < SWEEP_AFTER_MS) continue;
    if (await reportSignup(supabase, notifyEmail, resendKey, user)) sent++;
  }
  return sent;
}

async function sendFounderEmail(supabase: Admin, notifyEmail: string, resendKey: string, record: SignupRecord, emailOrNull: string | null): Promise<boolean> {
  const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true });
  const email = emailOrNull ?? "unknown email";
  const fullName = [record.first_name, record.last_name].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
  const name = fullName || "No name entered";
  const plan = record.is_pro ? "Pro" : "Free";
  const details = [
    plan,
    record.handedness ? `${record.handedness === "lefty" ? "Left" : "Right"}-handed` : null,
    record.handicap != null ? `${record.handicap} handicap` : null,
  ].filter(Boolean).join(" · ");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: "Range Rat <noreply@send.rangeratapp.com>",
      to: notifyEmail,
      subject: `New Range Rat signup: ${fullName || email}`,
      html: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333;">
  <h2 style="margin: 0 0 8px;">${escapeHtml(name)}</h2>
  <p style="margin: 0;"><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
  <p style="margin: 4px 0 0; color: #666;">${escapeHtml(details)}</p>
  ${count != null ? `<p style="margin: 16px 0 0; color: #666;">That makes ${count} users.</p>` : ""}
</div>`,
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    console.error("Resend error:", error);
    return false;
  }
  return true;
}

async function sendWelcome(supabase: Admin, record: SignupRecord, user: User): Promise<void> {
  const email = user.email;
  if (!email) return;
  // Skip if it already went out (a retried sweep) or emails are off.
  // Before the emails migration runs these columns don't exist; send anyway.
  const { data: flags, error: flagsError } = await supabase
    .from("profiles")
    .select("welcome_sent_at, emails_enabled")
    .eq("id", record.id)
    .maybeSingle();
  if (!flagsError && (flags?.welcome_sent_at || flags?.emails_enabled === false)) return;
  // App users can edit their own profile row, welcome_sent_at included. Only
  // the server can change app_metadata, so this is what really keeps it to one.
  if (user.app_metadata?.welcome_sent === true) return;
  const { error: markError } = await supabase.auth.admin.updateUserById(user.id, { app_metadata: { welcome_sent: true } });
  if (markError) throw new Error(`Welcome not marked: ${markError.message}`);

  // Confirmed the moment it was created means Confirm email is off in
  // Supabase, so nobody typed a code: this email carries the verify button.
  // With it on, the code email already does that job, and Google has already
  // checked the email of anyone who signed up with it.
  const autoConfirmed = !!user.email_confirmed_at
    && Date.parse(user.email_confirmed_at) - Date.parse(user.created_at) <= 2000
    && !googleProvedEmail(user);
  let verifyLink: string | null = null;
  if (autoConfirmed) {
    const { data: v, error: verifyError } = await supabase
      .from("profiles").select("email_verified_at").eq("id", record.id).maybeSingle();
    if (!verifyError && !v?.email_verified_at) verifyLink = verifyUrl(record.id, email);
  }

  const ok = await sendEmail(welcomeEmail({
    userId: record.id,
    email,
    // Closed the app before the name step: Google may still have given one
    firstName: (record.first_name ?? "").trim().slice(0, 40) || googleFirstName(user),
    isPro: !!record.is_pro,
    unsubscribe: unsubscribeUrl(record.id),
  }, record.is_pro ? null : await loadPitch(), verifyLink));

  if (ok && !flagsError) {
    const now = new Date().toISOString();
    await supabase.from("profiles").update({ welcome_sent_at: now, ...(verifyLink ? { verify_sent_at: now } : {}) }).eq("id", record.id);
  }
}
