import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getStripe } from "./_config.js";
import { EMAIL_FROM, EMAIL_REPLY_TO, escapeHtml } from "./_email.js";

// Sunday numbers email: one plain email to the owner only (SIGNUP_NOTIFY_EMAIL,
// the same address the signup notification uses). Never sent to golfers.
// Sent by api/email-cron.ts on Sundays Eastern, after the weekly recaps.
//
// Weeks are Monday to Sunday Eastern (weekKey). Accounts in public.admins are
// left out of every count, Stripe included (matched by email).
//
// Sources:
//   Paying members    profiles.is_pro for the total; Stripe subscriptions for
//                     new this week (created) and cancellations (canceled_at,
//                     which is when the golfer asked to cancel, even if Pro
//                     runs to the end of the period). Each cancel this week
//                     adds its reason when the Stripe portal collected one
//                     (subscription.cancellation_details).
//   Goal block        Paying here is stricter than profiles.is_pro: an active
//                     Stripe subscription (founding price included) that isn't
//                     set to end. Comped accounts have no subscription, so they
//                     don't count. The 4 week average is new minus canceled,
//                     per week, and free to paid is paying / all accounts.
//   Signups           auth.users created_at, with how many verified their email.
//   Pro rate          Pro accounts / all accounts.
//   Active users      distinct users with any app_events row that week.
//   Upgrade views     tab_viewed with tab /upgrade; taps are upgrade_clicked.
// app_events needs "grant select on public.app_events to service_role";
// without it those lines say the numbers are unavailable.

const DAY = 24 * 60 * 60 * 1000;

type Admin = SupabaseClient;

export interface OwnerReportInput {
  supabase: Admin;
  thisWeek: string;                 // Monday, YYYY-MM-DD
  weekKey: (at: string | number) => string;
  authUsers: Map<string, { email: string; createdAt: number }>;
  verifiedIds: Set<string> | null; // null before the quick signup migration
  profiles: { id: string; is_pro: boolean | null }[];
}

function prevWeek(key: string, n = 1): string {
  return new Date(Date.parse(key) - 7 * n * DAY).toISOString().slice(0, 10);
}

function pct(n: number, d: number): number {
  return d ? Math.round((n / d) * 1000) / 10 : 0;
}

function shortDate(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${m}/${d}`;
}

export async function loadAdminIds(supabase: Admin): Promise<Set<string>> {
  const { data, error } = await supabase.from("admins").select("user_id");
  if (error) console.error("owner report: admins query failed:", error.message);
  return new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id));
}

// Paying member goals (Jacob, 2026-12-30). The block uses the first date that
// hasn't passed. Add the next year's here.
const PAYING_GOALS = [
  { by: "2027-03-31", label: "Mar 31", target: 40 },
  { by: "2027-06-30", label: "Jun 30", target: 100 },
  { by: "2027-09-30", label: "Sep 30", target: 175 },
  { by: "2027-12-31", label: "Dec 31", target: 250 },
];
const FREE_TO_PAID_TARGET = 10; // percent
const PACE_WEEKS = 4;

const round1 = (n: number) => Math.round(n * 10) / 10;

function easternDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

// The lines at the top of the email: paying against this quarter's target, the
// pace it takes, and the free to paid rate. `stripe` is null when Stripe failed.
export function goalLines(
  stripe: { paying: number; payingBefore: number } | null, accounts: number, today: string,
): string[] {
  const goal = PAYING_GOALS.find((g) => g.by >= today);
  const against = goal ? ` of ${goal.target} by ${goal.label}` : "";
  if (!stripe) return [`Paying: unknown${against} (Stripe lookup failed)`];
  const { paying, payingBefore } = stripe;
  const lines = [`Paying: ${paying}${against}`];
  const average = `Last ${PACE_WEEKS} weeks averaged ${round1((paying - payingBefore) / PACE_WEEKS)}.`;
  if (goal) {
    // Never less than a week, so the last few days don't ask for a silly pace.
    const weeksLeft = Math.max(1, (Date.parse(goal.by) - Date.parse(today)) / (7 * DAY));
    lines.push(`Need ${round1(Math.max(0, goal.target - paying) / weeksLeft)} a week. ${average}`);
  } else {
    lines.push(average);
  }
  lines.push(`Free to paid: ${pct(paying, accounts)}% of accounts, target ${FREE_TO_PAID_TARGET}%`);
  return lines;
}

interface StripeWeek { paying: number; payingBefore: number; newThis: number; newLast: number; cancelThis: number; cancelLast: number; reasonsThis: string[] }

// Labels for the reason a golfer picks in the Stripe customer portal when
// cancellation reasons are turned on there (Settings, Billing, Customer portal).
const FEEDBACK_LABELS: Record<string, string> = {
  too_expensive: "too expensive",
  missing_features: "missing features",
  switched_service: "switched to something else",
  unused: "not using it enough",
  customer_service: "customer service",
  too_complex: "too hard to use",
  low_quality: "quality",
  other: "other",
};

// One cancellation's reason for the email: the picked reason plus the typed
// comment, or how it ended when Stripe canceled it (failed payment, dispute).
function cancelReason(s: Stripe.Subscription): string {
  const d = s.cancellation_details;
  const picked = d?.feedback ? FEEDBACK_LABELS[d.feedback] ?? d.feedback : null;
  const comment = d?.comment?.trim().replace(/\s+/g, " ").slice(0, 300) || null;
  if (picked || comment) return [picked, comment ? `"${comment}"` : null].filter(Boolean).join(", ");
  if (d?.reason === "payment_failed") return "payment failed";
  if (d?.reason === "payment_disputed") return "payment disputed";
  return "no reason given";
}

async function loadStripeWeeks(
  thisWeek: string, weekKey: OwnerReportInput["weekKey"], adminEmails: Set<string>, adminIds: Set<string>,
): Promise<StripeWeek | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const lastWeek = prevWeek(thisWeek);
    // Monday of the first of the last 4 weeks, this week included.
    const paceStart = prevWeek(thisWeek, PACE_WEEKS - 1);
    const out: StripeWeek = { paying: 0, payingBefore: 0, newThis: 0, newLast: 0, cancelThis: 0, cancelLast: 0, reasonsThis: [] };
    const subs = getStripe().subscriptions.list({ status: "all", limit: 100, expand: ["data.customer"] });
    for await (const s of subs as AsyncIterable<Stripe.Subscription>) {
      const customer = s.customer as Stripe.Customer | Stripe.DeletedCustomer | string;
      const email = typeof customer === "object" && !("deleted" in customer && customer.deleted)
        ? ((customer as Stripe.Customer).email ?? "").toLowerCase() : "";
      if (email && adminEmails.has(email)) continue;
      // Checkouts that never paid aren't members.
      if (s.status === "incomplete" || s.status === "incomplete_expired") continue;
      const created = weekKey(s.created * 1000);
      if (!adminIds.has(s.metadata?.userId ?? "")) {
        // canceled_at is when they asked to cancel, and clears if they resume.
        if (s.status === "active" && !s.canceled_at) out.paying++;
        if (created < paceStart && (!s.canceled_at || weekKey(s.canceled_at * 1000) >= paceStart)) out.payingBefore++;
      }
      if (created === thisWeek) out.newThis++;
      else if (created === lastWeek) out.newLast++;
      if (s.canceled_at) {
        const canceled = weekKey(s.canceled_at * 1000);
        if (canceled === thisWeek) { out.cancelThis++; out.reasonsThis.push(cancelReason(s)); }
        else if (canceled === lastWeek) out.cancelLast++;
      }
    }
    return out;
  } catch (err) {
    console.error("owner report: Stripe lookup failed:", err);
    return null;
  }
}

interface EventWeek { active: number; upgradeViews: number; paywallViews: number; upgradeClicks: number }

async function loadEventWeeks(
  supabase: Admin, thisWeek: string, weekKey: OwnerReportInput["weekKey"], adminIds: Set<string>,
): Promise<{ this: EventWeek; last: EventWeek } | null> {
  const lastWeek = prevWeek(thisWeek);
  // Two days of slack before last Monday covers the Eastern offset.
  const since = new Date(Date.parse(lastWeek) - 2 * DAY).toISOString();
  const empty = (): EventWeek & { users: Set<string> } =>
    ({ active: 0, upgradeViews: 0, paywallViews: 0, upgradeClicks: 0, users: new Set() });
  const weeks = { [thisWeek]: empty(), [lastWeek]: empty() };
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("app_events")
      .select("user_id, event_name, properties, created_at")
      .gte("created_at", since)
      .order("created_at")
      .range(from, from + 999);
    if (error) {
      console.error("owner report: app_events query failed:", error.message);
      return null;
    }
    for (const r of (data ?? []) as { user_id: string | null; event_name: string; properties: any; created_at: string }[]) {
      if (!r.user_id || adminIds.has(r.user_id)) continue;
      const w = weeks[weekKey(r.created_at)];
      if (!w) continue;
      w.users.add(r.user_id);
      if (r.event_name === "tab_viewed" && r.properties?.tab === "/upgrade") w.upgradeViews++;
      else if (r.event_name === "paywall_viewed") w.paywallViews++;
      else if (r.event_name === "upgrade_clicked") w.upgradeClicks++;
    }
    if (!data || data.length < 1000) break;
  }
  const done = (w: EventWeek & { users: Set<string> }): EventWeek =>
    ({ active: w.users.size, upgradeViews: w.upgradeViews, paywallViews: w.paywallViews, upgradeClicks: w.upgradeClicks });
  return { this: done(weeks[thisWeek]), last: done(weeks[lastWeek]) };
}

export async function buildOwnerReport(input: OwnerReportInput): Promise<{ subject: string; text: string }> {
  const { supabase, thisWeek, weekKey, authUsers, profiles, verifiedIds } = input;
  const lastWeek = prevWeek(thisWeek);
  const adminIds = await loadAdminIds(supabase);
  const adminEmails = new Set([...adminIds].map((id) => authUsers.get(id)?.email.toLowerCase()).filter(Boolean) as string[]);

  // Every account that can sign in, verified or not, minus admins.
  const accounts = [...authUsers.entries()].filter(([id]) => !adminIds.has(id));
  const proIds = new Set(profiles.filter((p) => p.is_pro && !adminIds.has(p.id) && authUsers.has(p.id)).map((p) => p.id));

  const [stripe, events] = await Promise.all([
    loadStripeWeeks(thisWeek, weekKey, adminEmails, adminIds),
    loadEventWeeks(supabase, thisWeek, weekKey, adminIds),
  ]);

  // One line per number, with last week's beside it. Pro means paying.
  const pro = proIds.size;
  const proLast = stripe ? pro - stripe.newThis + stripe.cancelThis : null;
  const total = accounts.length;
  const totalLast = accounts.filter(([, a]) => weekKey(a.createdAt) < thisWeek).length;
  const signupsIn = (week: string) => accounts.filter(([, a]) => weekKey(a.createdAt) === week).length;
  const verifiedNew = verifiedIds
    ? `, ${accounts.filter(([id, a]) => weekKey(a.createdAt) === thisWeek && verifiedIds.has(id)).length} verified` : "";
  const verifiedAll = verifiedIds ? `, ${accounts.filter(([id]) => verifiedIds.has(id)).length} verified` : "";
  const was = (n: number | string | null) => `(last week ${n ?? "unknown"})`;

  const lines: string[] = [...goalLines(stripe, total, easternDate(Date.now())), ""];
  lines.push(stripe
    ? `Pro (paying): ${pro} ${was(proLast)}, ${stripe.newThis} new ${was(stripe.newLast)}`
    : `Pro (paying): ${pro}, new this week unknown (Stripe lookup failed)`);
  lines.push(stripe
    ? `Cancellations: ${stripe.cancelThis} ${was(stripe.cancelLast)}`
    : "Cancellations: unknown (Stripe lookup failed)");
  if (stripe?.reasonsThis.length) lines.push(`Why they canceled: ${stripe.reasonsThis.join("; ")}`);
  lines.push(`Signups: ${signupsIn(thisWeek)} ${was(signupsIn(lastWeek))}${verifiedNew}`);
  lines.push(events
    ? `Upgrade views: ${events.this.upgradeViews} ${was(events.last.upgradeViews)}, taps: ${events.this.upgradeClicks} ${was(events.last.upgradeClicks)}`
    : "Upgrade views and taps: unavailable (app_events can't be read)");
  lines.push(`Pro rate: ${pct(pro, total)}% of accounts ${was(proLast === null ? null : `${pct(proLast, totalLast)}%`)}`);
  lines.push(`Accounts: ${total} ${was(totalLast)}${verifiedAll}`);
  lines.push(events
    ? `Active this week: ${events.this.active} ${was(events.last.active)}`
    : "Active this week: unavailable (app_events can't be read)");
  lines.push("");
  lines.push(`Week of ${shortDate(thisWeek)}, Monday to Sunday Eastern. Admin accounts left out.`);

  return { subject: `Range Rat numbers, week of ${shortDate(thisWeek)}`, text: lines.join("\n") };
}

// Sends straight to Resend with an idempotency key, so a retried cron run
// can't send the same week twice.
export async function sendOwnerReport(to: string, week: string, report: { subject: string; text: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      "Idempotency-Key": `owner-report-${week}`,
    },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to,
      reply_to: EMAIL_REPLY_TO,
      subject: report.subject,
      text: report.text,
      html: `<pre style="font-family: -apple-system, Helvetica, Arial, sans-serif; font-size: 15px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(report.text)}</pre>`,
    }),
  });
  if (!res.ok) console.error("owner report: Resend error:", await res.json().catch(() => ({})));
  return res.ok;
}
