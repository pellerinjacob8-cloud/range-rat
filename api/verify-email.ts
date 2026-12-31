import type { IncomingMessage, ServerResponse } from "http";
import { ensureSentry, Sentry } from "./_sentry.js";
import { getStripe, getSupabaseAdmin } from "./_config.js";
import { appUrl, escapeHtml, sendEmail, verifyTokenMatches, verifyUrl } from "./_email.js";
import { verifyEmail } from "./_emailTemplates.js";
import { clearUnprovenPassword, googleProvedEmail, hasGoogleIdentity } from "./_google.js";

// Email verification for quick signups (profiles.email_verified_at).
//
// From the emailed link, no login needed (the link is signed, see _email.ts):
//   GET  ?u=&x=&t=   a small page that verifies right away with a POST, so a
//                    mail scanner opening the link doesn't verify anyone
//   POST ?u=&x=&t=   marks the email verified
//
// From the app, as JSON with Authorization: Bearer <user token>:
//   { action: "send" }            sends the verify email again
//   { action: "change", email }   fixes a mistyped email, then sends to it
//   { action: "sync" }            after a signup code or Google: marks it verified.
//                                 After an email change made outside the app:
//                                 sends one verify email to the new address

const RESEND_WAIT_MS = 60 * 1000;
const MAX_SENDS = 10; // per account, so nobody can flood a stranger's inbox
const MAX_TAKEN = 10; // per account, so nobody can look up who has an account

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 4096) { req.destroy(); reject(new Error("Body too large")); }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function page(res: ServerResponse, status: number, title: string, message: string, extra = "") {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Referrer-Policy": "no-referrer" });
  res.end(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin: 0; background: #f4f1ea; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2a37;">
<div style="max-width: 440px; margin: 48px auto; padding: 28px; background: #fff; border-radius: 16px;">
  <p style="margin: 0 0 18px; font-size: 13px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: #0D2D5A;">Range Rat</p>
  <h1 style="margin: 0 0 10px; font-size: 22px;">${escapeHtml(title)}</h1>
  <p style="margin: 0 0 20px; font-size: 16px; line-height: 1.6;">${escapeHtml(message)}</p>
  ${extra}
</div>
</body></html>`);
}

const BUTTON = "display: inline-block; border: 0; background: #0D2D5A; color: #fff; text-decoration: none; font-family: inherit; font-weight: 700; font-size: 16px; padding: 14px 24px; border-radius: 12px;";

type Admin = ReturnType<typeof getSupabaseAdmin>;

// False when the account no longer has this email (it changed just now).
async function markVerified(supabase: Admin, userId: string, email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("mark_email_verified", { p_user_id: userId, p_email: email });
  if (error) throw new Error(error.message);
  return data === true;
}

async function handleLink(req: IncomingMessage, res: ServerResponse, supabase: Admin, url: URL) {
  const userId = url.searchParams.get("u") ?? "";
  const expires = url.searchParams.get("x") ?? "";
  const token = url.searchParams.get("t") ?? "";
  const open = `<a href="${appUrl()}/" style="${BUTTON}">Open Range Rat</a>`;

  const { data } = /^[0-9a-f-]{36}$/i.test(userId)
    ? await supabase.auth.admin.getUserById(userId)
    : { data: null };
  const email = data?.user?.email;
  // Someone else's Google sign in is attached: never verify, same as sync
  const otherGoogle = !!data?.user && hasGoogleIdentity(data.user) && !googleProvedEmail(data.user);
  const notRecognized = () => page(res, 400, "Link not recognized", "This link is old or was replaced by a newer one. Open Range Rat and tap Verify your email to get a new one.", open);
  if (!email || otherGoogle || !verifyTokenMatches(userId, email, expires, token)) {
    notRecognized();
    return;
  }

  if (req.method === "GET") {
    page(res, 200, "Verifying your email", "This only takes a second.",
      `<form id="f" method="post"><button type="submit" style="${BUTTON}">Verify my email</button></form><script>document.getElementById("f").submit()</script>`);
    return;
  }

  if (!(await markVerified(supabase, userId, email))) {
    notRecognized();
    return;
  }
  page(res, 200, "You're verified", "Thanks. Your account is all set.", open);
}

// Takes one of the account's sends, at most one a minute. A fixed typo skips
// that wait: the email before it went to the wrong address. The update only
// matches when it's allowed, so two quick taps can't both send.
async function claimSend(supabase: Admin, userId: string, count: number, wait: boolean): Promise<boolean> {
  if (count >= MAX_SENDS) return false;
  const cutoff = new Date(Date.now() - RESEND_WAIT_MS).toISOString();
  let claim = supabase
    .from("profiles")
    .update({ verify_sent_at: new Date().toISOString(), verify_send_count: count + 1 })
    .eq("id", userId)
    .eq("verify_send_count", count);
  if (wait) claim = claim.or(`verify_sent_at.is.null,verify_sent_at.lt.${cutoff}`);
  const { data, error } = await claim.select("id");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

// Gives a claimed send back when the email couldn't be changed, so none went out.
async function returnSend(supabase: Admin, userId: string, count: number, sentAt: string | null): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({ verify_sent_at: sentAt, verify_send_count: count })
    .eq("id", userId)
    .eq("verify_send_count", count + 1);
  if (error) console.error("verify-email: send not returned:", error.message);
}

// The billing portal and account deletion find the Stripe customer by email,
// so a Pro member's fixed email has to change there too.
async function moveStripeEmail(userId: string, from: string, to: string): Promise<void> {
  const stripe = getStripe();
  for await (const customer of stripe.customers.list({ email: from, limit: 100 })) {
    const subs = await stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 100 });
    if (subs.data.some((s) => s.metadata?.userId === userId)) {
      await stripe.customers.update(customer.id, { email: to });
    }
  }
}

async function handleApp(req: IncomingMessage, res: ServerResponse, supabase: Admin, token: string) {
  const json = (status: number, body: Record<string, unknown>) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user?.email) return json(401, { error: "Please sign in again." });

  let body: { action?: unknown; email?: unknown };
  try { body = JSON.parse((await readBody(req)) || "{}"); } catch { return json(400, { error: "Bad request" }); }

  const { data: row, error } = await supabase
    .from("profiles")
    .select("first_name, is_pro, email_verified_at, email_changed_at, verify_sent_at, verify_send_count")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return json(404, { error: "Account not found." });
  if (row.email_verified_at) return json(200, { verified: true });

  // The link never works while a Google sign in for another address is attached
  const otherGoogle = hasGoogleIdentity(user) && !googleProvedEmail(user);
  const sendLink = async (to: string): Promise<boolean> => {
    const link = verifyUrl(user.id, to);
    return !!link && await sendEmail(verifyEmail({
      userId: user.id, email: to, firstName: (row.first_name ?? "").trim(), isPro: !!row.is_pro, unsubscribe: null,
    }, link));
  };

  if (body.action === "sync") {
    // A typed code confirms the email seconds after signup. With Confirm email
    // off, Supabase confirms it at the same moment, which proves nothing.
    const typedCode = !!user.email_confirmed_at
      && Date.parse(user.email_confirmed_at) - Date.parse(user.created_at) > 2000
      && user.app_metadata?.email_changed !== true
      && !row.email_changed_at;
    const google = googleProvedEmail(user);
    if (typedCode || google) {
      // Before marking it verified, so a failure here is tried again
      if (!typedCode) await clearUnprovenPassword(supabase, user, token);
      return json(200, { verified: await markVerified(supabase, user.id, user.email) });
    }
    // Changed outside the app and nothing sent to the new address yet. A
    // change made below sends its own email and stamps verify_sent_at after.
    const needsEmail = !!row.email_changed_at && !otherGoogle
      && (!row.verify_sent_at || Date.parse(row.verify_sent_at) < Date.parse(row.email_changed_at));
    const count: number = row.verify_send_count ?? 0;
    if (needsEmail && await claimSend(supabase, user.id, count, false) && !(await sendLink(user.email))) {
      await returnSend(supabase, user.id, count, row.verify_sent_at); // the next open tries again
    }
    return json(200, { verified: false, email: user.email });
  }

  let email = user.email;
  let newEmail: string | null = null;
  if (body.action === "change") {
    newEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (newEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return json(400, { error: "Enter a valid email address." });
    if (newEmail === email.toLowerCase()) newEmail = null;
    // Google gave us the address, so there is no typo to fix, and the Google
    // sign in would stay attached to an account under someone else's email
    if (newEmail && hasGoogleIdentity(user)) return json(400, { error: "Your email comes from Google. Write to support@rangeratapp.com to change it." });
  } else if (body.action !== "send") {
    return json(400, { error: "Bad request" });
  }

  if (otherGoogle) return json(400, { error: "This account's Google sign in uses a different email. Write to support@rangeratapp.com and we'll sort it out." });

  const sends: number = row.verify_send_count ?? 0;
  const takenTries = Number(user.app_metadata?.email_taken_tries) || 0;
  if (sends >= MAX_SENDS || (newEmail && takenTries >= MAX_TAKEN)) {
    return json(429, { error: "Too many tries. Write to support@rangeratapp.com and we'll sort it out." });
  }
  if (!(await claimSend(supabase, user.id, sends, !newEmail))) {
    return json(429, { error: newEmail ? "Couldn't change your email. Please try again." : "We just sent one. Wait a minute, then try again." });
  }

  if (newEmail) {
    // email_confirm keeps sign in working. email_changed stops that automatic
    // confirmation from ever counting as verified.
    const { error: changeError } = await supabase.auth.admin.updateUserById(user.id, {
      email: newEmail, email_confirm: true, app_metadata: { email_changed: true },
    });
    if (changeError) {
      const taken = changeError.code === "email_exists" || /already/i.test(changeError.message);
      if (taken) {
        const { error: countError } = await supabase.auth.admin.updateUserById(user.id, { app_metadata: { email_taken_tries: takenTries + 1 } });
        // Not counted: keep the send used, so tries still run out
        if (countError) console.error("verify-email: try not counted:", countError.message);
        else await returnSend(supabase, user.id, sends, row.verify_sent_at);
      } else {
        console.error("verify-email change failed:", changeError.message);
        await returnSend(supabase, user.id, sends, row.verify_sent_at);
      }
      return json(taken ? 409 : 500, { error: taken ? "That email already has an account." : "Couldn't change your email. Please try again." });
    }
    // Later than email_changed_at, so sync doesn't send a second one
    const { error: stampError } = await supabase
      .from("profiles").update({ verify_sent_at: new Date().toISOString() }).eq("id", user.id);
    if (stampError) console.error("verify-email: send time not saved:", stampError.message);
    if (row.is_pro) {
      try {
        await moveStripeEmail(user.id, email, newEmail);
      } catch (err) {
        // The email itself is fixed; billing needs a hand.
        Sentry.captureException(err);
        console.error(`verify-email: Stripe email not moved for user ${user.id}:`, err);
      }
    }
    email = newEmail;
  }

  if (!(await sendLink(email))) return json(502, { error: "Couldn't send the email. Please try again in a minute.", email });
  return json(200, { sent: true, email });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();
  if (req.method !== "GET" && req.method !== "POST") {
    res.writeHead(405);
    res.end();
    return;
  }
  const token = String(req.headers["authorization"] || "").replace(/^Bearer\s+/i, "");
  try {
    const supabase = getSupabaseAdmin();
    if (req.method === "POST" && token) await handleApp(req, res, supabase, token);
    else await handleLink(req, res, supabase, new URL(req.url ?? "/", "http://localhost"));
  } catch (err) {
    Sentry.captureException(err);
    console.error("verify-email error:", err);
    if (token) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Something went wrong. Please try again." }));
    } else {
      page(res, 500, "Something went wrong", "Please try the link again in a minute.");
    }
  }
}
