import type { IncomingMessage, ServerResponse } from "http";
import { timingSafeEqual } from "crypto";
import { ensureSentry, Sentry } from "./_sentry.js";
import { getStripe, getSupabaseAdmin } from "./_config.js";
import { loadPitch, sendBatch, unsubscribeUrl, type OutgoingEmail } from "./_email.js";
import type Stripe from "stripe";
import { day3Email, nudgeEmail, proThanksEmail, recapEmail, type Recipient, type WeekStats } from "./_emailTemplates.js";
import { buildOwnerReport, loadAdminIds, sendOwnerReport } from "./_ownerReport.js";

// Daily email job, run by Vercel Cron at 23:00 UTC (6 PM Eastern in winter,
// 7 PM in summer). Hobby plan crons run once a day, somewhere in that hour.
//   Every day: practice nudge, once, to golfers 14+ days past their last
//     practice (or past signup if they never practiced), within the last 60 days.
//   Sundays (Eastern): weekly recap to golfers who did something this week
//     (Monday to Sunday Eastern, the same week the app's streak uses).
//   Sundays (Eastern), after the recaps: the Sunday numbers email to the
//     owner only (SIGNUP_NOTIFY_EMAIL), see _ownerReport.ts.
//   Every day, once per account (supabase-migration-founder-emails.sql):
//     Pro thank you 3 to 14 days after the Stripe subscription started, and
//     the day 3 email (one session to try) to free accounts 3 to 10 days
//     after signup. Admins are skipped, and anyone getting a recap or nudge
//     that day waits until the next run, so nobody gets two in one day.
// Recaps, nudges and the day 3 email only go to verified emails
// (profiles.email_verified_at, supabase-migration-quick-signup.sql).
// Skips anyone with emails_enabled = false. Until supabase-migration-emails.sql
// runs, it does nothing.
//
// Env vars (server-only):
//   CRON_SECRET               Vercel sends it as "Authorization: Bearer ..."
//   RESEND_API_KEY, EMAIL_UNSUBSCRIBE_SECRET (see _email.ts)
//
// Manual check without sending: GET /api/email-cron?dry=1 with the same
// Authorization header returns who would get what. Add &recap=1 to include
// the recap on a day that isn't Sunday, or &owner=1 to see the owner's
// Sunday numbers email text.

const DAY = 24 * 60 * 60 * 1000;
const NUDGE_AFTER_DAYS = 14;
const NUDGE_WINDOW_DAYS = 60;
const PRO_THANKS_AFTER_DAYS = 3;
const PRO_THANKS_WINDOW_DAYS = 14;
const DAY3_AFTER_DAYS = 3;
const DAY3_WINDOW_DAYS = 10;

const TEST_NAMES: Record<string, string> = {
  stock: "Stock Club Test",
  ladder: "Distance Ladder",
  fairway: "Fairway Finder",
};

function authorized(req: IncomingMessage, secret: string): boolean {
  const provided = req.headers.authorization ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Same week the app uses for streaks and "this week": Monday to Sunday,
// Eastern. Matches weekKey in src/lib/freeTaste.ts.
const NY_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short",
});
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function weekKey(at: string | number): string {
  const parts = Object.fromEntries(NY_PARTS.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  const sinceMonday = Math.max(0, WEEKDAYS.indexOf(parts.weekday));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) - sinceMonday)).toISOString().slice(0, 10);
}
function prevWeek(key: string): string {
  return new Date(Date.parse(key) - 7 * DAY).toISOString().slice(0, 10);
}

function isSundayEastern(now: Date): boolean {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(now) === "Sun";
}

type Admin = ReturnType<typeof getSupabaseAdmin>;

// PostgREST returns at most 1000 rows per request, so page through.
async function fetchSince<T>(supabase: Admin, table: string, cols: string, dateCol: string, since: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(cols).gte(dateCol, since).order(dateCol).range(from, from + 999);
    if (error) {
      // A missing optional table (combine_attempts, test_attempts) shouldn't stop the job.
      console.error(`email-cron: ${table} query failed:`, error.message);
      return out;
    }
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

interface ProfileRow {
  id: string;
  first_name: string | null;
  is_pro: boolean | null;
  emails_enabled: boolean | null;
  last_recap_at: string | null;
  last_nudge_at: string | null;
}

interface AuthInfo { email: string; createdAt: number }

async function loadAuthUsers(supabase: Admin): Promise<Map<string, AuthInfo>> {
  const users = new Map<string, AuthInfo>();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) {
      if (u.email && u.email_confirmed_at) users.set(u.id, { email: u.email, createdAt: Date.parse(u.created_at) });
    }
    if (data.users.length < 1000) return users;
  }
}

// When each current Pro member's Stripe subscription started, by user id
// (subscription metadata userId, else the customer's email). Null when
// Stripe isn't configured or the lookup fails, so the thank you just waits.
async function loadProSince(authUsers: Map<string, AuthInfo>): Promise<Map<string, number> | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const byEmail = new Map([...authUsers.entries()].map(([id, a]) => [a.email.toLowerCase(), id]));
    const out = new Map<string, number>();
    const subs = getStripe().subscriptions.list({ status: "all", limit: 100, expand: ["data.customer"] });
    for await (const s of subs as AsyncIterable<Stripe.Subscription>) {
      if (s.status !== "active" && s.status !== "trialing") continue;
      const customer = s.customer as Stripe.Customer | Stripe.DeletedCustomer | string;
      const email = typeof customer === "object" && !("deleted" in customer && customer.deleted)
        ? ((customer as Stripe.Customer).email ?? "").toLowerCase() : "";
      const id = s.metadata?.userId || byEmail.get(email);
      if (!id) continue;
      const started = s.created * 1000;
      if (started > (out.get(id) ?? 0)) out.set(id, started);
    }
    return out;
  } catch (err) {
    console.error("email-cron: Stripe lookup for Pro thank you failed:", err);
    return null;
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();
  res.setHeader("Content-Type", "application/json");

  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !process.env.RESEND_API_KEY) {
    console.error("email-cron misconfigured: need CRON_SECRET and RESEND_API_KEY");
    res.writeHead(503);
    res.end(JSON.stringify({ error: "Server configuration error" }));
    return;
  }
  if (!authorized(req, secret)) {
    res.writeHead(401);
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  const url = new URL(req.url ?? "/", "http://localhost");
  const dry = url.searchParams.get("dry") === "1";
  const now = new Date();
  const nowMs = now.getTime();
  const doRecap = isSundayEastern(now) || (dry && url.searchParams.get("recap") === "1");
  const doOwner = isSundayEastern(now) || (dry && url.searchParams.get("owner") === "1");

  try {
    const supabase = getSupabaseAdmin();

    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("id, first_name, is_pro, emails_enabled, last_recap_at, last_nudge_at");
    if (profilesError) {
      // Most likely the emails migration hasn't run yet.
      console.error("email-cron: profiles query failed:", profilesError.message);
      res.writeHead(200);
      res.end(JSON.stringify({ skipped: "profiles email columns missing" }));
      return;
    }

    // Nudges only look back this far; the streak needs the full history.
    const nudgeSinceMs = nowMs - (NUDGE_WINDOW_DAYS + NUDGE_AFTER_DAYS) * DAY;
    const since = new Date(0).toISOString();
    const [authUsers, sessions, tests, combines, rounds] = await Promise.all([
      loadAuthUsers(supabase),
      fetchSince<{ user_id: string; completed_at: string; total_balls: number | null; area: string | null; goal: string | null }>(
        supabase, "sessions", "user_id, completed_at, total_balls, area, goal", "completed_at", since),
      fetchSince<{ user_id: string; completed_at: string; test_id: string; club: string | null; hits: number; total: number }>(
        supabase, "test_attempts", "user_id, completed_at, test_id, club, hits, total", "completed_at", since),
      fetchSince<{ user_id: string; completed_at: string }>(
        supabase, "combine_attempts", "user_id, completed_at", "completed_at", since),
      fetchSince<{ user_id: string; recorded_at: string; kind: string | null; round_type: string | null; logged_at: string | null }>(
        supabase, "handicap_history", "user_id, recorded_at, kind, round_type, logged_at", "recorded_at", since),
    ]);

    const thisWeek = weekKey(nowMs);
    const lastWeek = prevWeek(thisWeek);
    // Weeks with any activity, per golfer, for the weekly streak.
    const activeWeeks = new Map<string, Set<string>>();
    const markWeek = (id: string, week: string) => {
      let w = activeWeeks.get(id);
      if (!w) { w = new Set(); activeWeeks.set(id, w); }
      w.add(week);
    };
    const stats = new Map<string, WeekStats>();
    const lastPractice = new Map<string, number>();
    const statsFor = (id: string) => {
      let s = stats.get(id);
      if (!s) {
        s = { balls: 0, sessions: 0, range: 0, putting: 0, chipping: 0, tests: 0, bestTest: null, combines: 0, rounds: 0, simRounds: 0, streak: 0, lastWeekBalls: 0 };
        stats.set(id, s);
      }
      return s;
    };
    const practiced = (id: string, t: number) => {
      if (t >= nudgeSinceMs && t > (lastPractice.get(id) ?? 0)) lastPractice.set(id, t);
    };

    for (const r of sessions) {
      const t = Date.parse(r.completed_at);
      practiced(r.user_id, t);
      const week = weekKey(t);
      // Same rule as the app's streak: 1 to 4 balls don't count (Up and Down
      // saves holes, so it always does).
      if (!r.total_balls || r.total_balls >= 5 || (r.goal ?? "").startsWith("chipping-updown")) markWeek(r.user_id, week);
      const area = r.area ?? "range";
      // Putts aren't "balls hit"; range and chipping balls are.
      const balls = area === "putting" ? 0 : r.total_balls ?? 0;
      if (week === thisWeek) {
        const s = statsFor(r.user_id);
        s.sessions++;
        s.balls += balls;
        if (area === "putting") s.putting++;
        else if (area === "chipping") s.chipping++;
        else s.range++;
      } else if (week === lastWeek) {
        statsFor(r.user_id).lastWeekBalls += balls;
      }
    }
    for (const r of tests) {
      const t = Date.parse(r.completed_at);
      practiced(r.user_id, t);
      const week = weekKey(t);
      markWeek(r.user_id, week);
      if (week !== thisWeek || !r.total) continue;
      const s = statsFor(r.user_id);
      s.tests++;
      const percent = Math.round((r.hits / r.total) * 100);
      // Built and putting tests are stored as custom:<id> with their name in club.
      const name = r.test_id.startsWith("custom:") ? (r.club ?? "").trim() || "Your test" : TEST_NAMES[r.test_id] ?? "Test";
      if (!s.bestTest || percent > s.bestTest.percent) s.bestTest = { name, percent };
    }
    for (const r of combines) {
      const t = Date.parse(r.completed_at);
      practiced(r.user_id, t);
      const week = weekKey(t);
      markWeek(r.user_id, week);
      if (week === thisWeek) statsFor(r.user_id).combines++;
    }
    for (const r of rounds) {
      // Index updates are not rounds. Rows from before the rounds migration
      // have no kind and are skipped too.
      if (r.kind !== "round") continue;
      const week = weekKey(r.recorded_at);
      // A round counts in the week it was played, like the calendar. A round
      // backlogged from an earlier week doesn't count for the streak.
      if (!r.logged_at || weekKey(r.logged_at) === week) markWeek(r.user_id, week);
      if (week !== thisWeek) continue;
      const s = statsFor(r.user_id);
      if (r.round_type === "sim") s.simRounds++;
      else s.rounds++;
    }
    for (const [id, s] of stats) {
      const weeks = activeWeeks.get(id);
      let cur = thisWeek;
      while (weeks?.has(cur)) { s.streak++; cur = prevWeek(cur); }
    }

    // Read apart from the main profile query, so emails keep going as before
    // until the quick signup migration runs (null = everyone counts).
    const { data: verifiedRows, error: verifiedError } = await supabase
      .from("profiles").select("id").not("email_verified_at", "is", null);
    if (verifiedError) console.error("email-cron: email_verified_at missing:", verifiedError.message);
    const verifiedIds = verifiedError ? null : new Set((verifiedRows ?? []).map((r) => r.id as string));
    const isVerified = (id: string) => !verifiedIds || verifiedIds.has(id);

    const pitch = await loadPitch();
    const recaps: { id: string; email: OutgoingEmail }[] = [];
    const nudges: { id: string; email: OutgoingEmail }[] = [];
    const recipientFor = (p: ProfileRow, auth: AuthInfo): Recipient => ({
      userId: p.id,
      email: auth.email,
      firstName: (p.first_name ?? "").trim(),
      isPro: !!p.is_pro,
      unsubscribe: unsubscribeUrl(p.id),
    });

    for (const p of (profiles ?? []) as ProfileRow[]) {
      if (p.emails_enabled === false || !isVerified(p.id)) continue;
      const auth = authUsers.get(p.id);
      if (!auth) continue;
      const recipient = recipientFor(p, auth);

      const s = stats.get(p.id);
      const activeThisWeek = !!s && (s.sessions + s.tests + s.combines + s.rounds + s.simRounds) > 0;
      if (doRecap && activeThisWeek) {
        // Guard against a retried run sending twice.
        const lastRecap = p.last_recap_at ? Date.parse(p.last_recap_at) : 0;
        if (nowMs - lastRecap > 5 * DAY) recaps.push({ id: p.id, email: recapEmail(recipient, s!, pitch) });
        continue;
      }

      const last = lastPractice.get(p.id);
      const ref = last ?? auth.createdAt;
      const daysSince = (nowMs - ref) / DAY;
      const lastNudge = p.last_nudge_at ? Date.parse(p.last_nudge_at) : 0;
      if (daysSince >= NUDGE_AFTER_DAYS && daysSince <= NUDGE_WINDOW_DAYS && lastNudge < ref) {
        nudges.push({ id: p.id, email: nudgeEmail(recipient, last !== undefined, pitch) });
      }
    }

    // Founder emails. Their sent columns are read apart from the main profile
    // query, so recaps and nudges keep going before the migration runs.
    const proThanks: { id: string; email: OutgoingEmail }[] = [];
    const day3s: { id: string; email: OutgoingEmail }[] = [];
    const { data: sentRows, error: sentError } = await supabase
      .from("profiles")
      .select("id, pro_thanks_sent_at, day3_sent_at");
    if (sentError) {
      console.error("email-cron: founder email columns missing:", sentError.message);
    } else {
      const sent = new Map(((sentRows ?? []) as { id: string; pro_thanks_sent_at: string | null; day3_sent_at: string | null }[])
        .map((r) => [r.id, r]));
      const adminIds = await loadAdminIds(supabase);
      const busy = new Set([...recaps, ...nudges].map((x) => x.id));
      const proSince = await loadProSince(authUsers);
      for (const p of (profiles ?? []) as ProfileRow[]) {
        if (p.emails_enabled === false || adminIds.has(p.id) || busy.has(p.id)) continue;
        const auth = authUsers.get(p.id);
        const row = sent.get(p.id);
        if (!auth || !row) continue;
        if (p.is_pro) {
          const since = proSince?.get(p.id);
          const days = since === undefined ? -1 : (nowMs - since) / DAY;
          if (!row.pro_thanks_sent_at && days >= PRO_THANKS_AFTER_DAYS && days <= PRO_THANKS_WINDOW_DAYS) {
            proThanks.push({ id: p.id, email: proThanksEmail(recipientFor(p, auth)) });
          }
          continue;
        }
        const days = (nowMs - auth.createdAt) / DAY;
        if (!row.day3_sent_at && isVerified(p.id) && days >= DAY3_AFTER_DAYS && days <= DAY3_WINDOW_DAYS) {
          day3s.push({ id: p.id, email: day3Email(recipientFor(p, auth)) });
        }
      }
    }

    const ownerTo = process.env.SIGNUP_NOTIFY_EMAIL?.trim();
    const makeOwnerReport = () => buildOwnerReport({
      supabase, thisWeek, weekKey, authUsers, profiles: (profiles ?? []) as ProfileRow[], verifiedIds,
    });

    if (dry) {
      res.writeHead(200);
      res.end(JSON.stringify({
        dry: true,
        recapDay: doRecap,
        recaps: recaps.map((r) => ({ to: r.email.to, subject: r.email.subject })),
        nudges: nudges.map((n) => ({ to: n.email.to, subject: n.email.subject })),
        proThanks: proThanks.map((n) => ({ to: n.email.to, subject: n.email.subject })),
        day3: day3s.map((n) => ({ to: n.email.to, subject: n.email.subject })),
        ...(doOwner ? { owner: ownerTo ? await makeOwnerReport() : "SIGNUP_NOTIFY_EMAIL not set" } : {}),
      }));
      return;
    }

    const stamp = now.toISOString();
    const send = async (items: { id: string; email: OutgoingEmail }[], column: "last_recap_at" | "last_nudge_at" | "pro_thanks_sent_at" | "day3_sent_at") => {
      let sent = 0;
      for (let i = 0; i < items.length; i += 100) {
        const chunk = items.slice(i, i + 100);
        const n = await sendBatch(chunk.map((c) => c.email));
        if (n === chunk.length) {
          sent += n;
          await supabase.from("profiles").update({ [column]: stamp }).in("id", chunk.map((c) => c.id));
        }
      }
      return sent;
    };
    const recapsSent = await send(recaps, "last_recap_at");
    const nudgesSent = await send(nudges, "last_nudge_at");
    const proThanksSent = await send(proThanks, "pro_thanks_sent_at");
    const day3Sent = await send(day3s, "day3_sent_at");

    // Owner's Sunday numbers, after the golfer emails. A failure here is
    // logged and never affects the recaps or nudges above.
    let ownerSent = false;
    if (doOwner && ownerTo) {
      try {
        ownerSent = await sendOwnerReport(ownerTo, thisWeek, await makeOwnerReport());
      } catch (err) {
        Sentry.captureException(err);
        console.error("email-cron: owner report error:", err);
      }
    }

    res.writeHead(200);
    res.end(JSON.stringify({ recapsSent, nudgesSent, proThanksSent, day3Sent, ownerSent }));
  } catch (err: any) {
    Sentry.captureException(err);
    console.error("email-cron error:", err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}
