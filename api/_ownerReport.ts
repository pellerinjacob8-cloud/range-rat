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
//                     runs to the end of the period).
//   Signups           auth.users created_at (confirmed emails only).
//   Free to Pro rate  Pro accounts / all accounts, against a 10% target.
//   Active users      distinct users with any app_events row that week.
//   Upgrade views     tab_viewed with tab /upgrade, plus paywall_viewed
//                     (locked card pop-ups) and upgrade_clicked.
// app_events needs "grant select on public.app_events to service_role";
// without it those two lines say the numbers are unavailable.

const DAY = 24 * 60 * 60 * 1000;
const TARGET_RATE = 10;

type Admin = SupabaseClient;

export interface OwnerReportInput {
  supabase: Admin;
  thisWeek: string;                 // Monday, YYYY-MM-DD
  weekKey: (at: string | number) => string;
  authUsers: Map<string, { email: string; createdAt: number }>;
  profiles: { id: string; is_pro: boolean | null }[];
}

function prevWeek(key: string, n = 1): string {
  return new Date(Date.parse(key) - 7 * n * DAY).toISOString().slice(0, 10);
}

function delta(now: number, before: number): string {
  const d = now - before;
  return d === 0 ? "same as last week" : `${d > 0 ? "+" : ""}${d} vs last week`;
}

function pct(n: number, d: number): number {
  return d ? Math.round((n / d) * 1000) / 10 : 0;
}

function shortDate(key: string): string {
  const [, m, d] = key.split("-").map(Number);
  return `${m}/${d}`;
}

async function loadAdminIds(supabase: Admin): Promise<Set<string>> {
  const { data, error } = await supabase.from("admins").select("user_id");
  if (error) console.error("owner report: admins query failed:", error.message);
  return new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id));
}

interface StripeWeek { newThis: number; newLast: number; cancelThis: number; cancelLast: number }

async function loadStripeWeeks(
  thisWeek: string, weekKey: OwnerReportInput["weekKey"], adminEmails: Set<string>,
): Promise<StripeWeek | null> {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  try {
    const lastWeek = prevWeek(thisWeek);
    const out: StripeWeek = { newThis: 0, newLast: 0, cancelThis: 0, cancelLast: 0 };
    const subs = getStripe().subscriptions.list({ status: "all", limit: 100, expand: ["data.customer"] });
    for await (const s of subs as AsyncIterable<Stripe.Subscription>) {
      const customer = s.customer as Stripe.Customer | Stripe.DeletedCustomer | string;
      const email = typeof customer === "object" && !("deleted" in customer && customer.deleted)
        ? ((customer as Stripe.Customer).email ?? "").toLowerCase() : "";
      if (email && adminEmails.has(email)) continue;
      // Checkouts that never paid aren't members.
      if (s.status === "incomplete" || s.status === "incomplete_expired") continue;
      const created = weekKey(s.created * 1000);
      if (created === thisWeek) out.newThis++;
      else if (created === lastWeek) out.newLast++;
      if (s.canceled_at) {
        const canceled = weekKey(s.canceled_at * 1000);
        if (canceled === thisWeek) out.cancelThis++;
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
  const { supabase, thisWeek, weekKey, authUsers, profiles } = input;
  const lastWeek = prevWeek(thisWeek);
  const adminIds = await loadAdminIds(supabase);
  const adminEmails = new Set([...adminIds].map((id) => authUsers.get(id)?.email.toLowerCase()).filter(Boolean) as string[]);

  // Accounts with a confirmed email, minus admins.
  const accounts = [...authUsers.entries()].filter(([id]) => !adminIds.has(id));
  const proIds = new Set(profiles.filter((p) => p.is_pro && !adminIds.has(p.id) && authUsers.has(p.id)).map((p) => p.id));

  const [stripe, events] = await Promise.all([
    loadStripeWeeks(thisWeek, weekKey, adminEmails),
    loadEventWeeks(supabase, thisWeek, weekKey, adminIds),
  ]);

  const lines: string[] = [];

  // 1. Paying members
  const pro = proIds.size;
  if (stripe) {
    // Net change this week: new members minus cancellations.
    const proLast = pro - stripe.newThis + stripe.cancelThis;
    lines.push(`Paying members: ${pro} (${delta(pro, proLast)})`);
    lines.push(`New Pro this week: ${stripe.newThis} (${delta(stripe.newThis, stripe.newLast)})`);
    lines.push(`Cancellations this week: ${stripe.cancelThis} (${delta(stripe.cancelThis, stripe.cancelLast)})`);
  } else {
    lines.push(`Paying members: ${pro}`);
    lines.push("New Pro and cancellations: Stripe lookup failed this week");
  }
  lines.push("");

  // 2. Signups, this week plus the 4 before it
  const signupsIn = (week: string) => accounts.filter(([, a]) => weekKey(a.createdAt) === week).length;
  const signupsThis = signupsIn(thisWeek);
  lines.push(`Signups this week: ${signupsThis} (${delta(signupsThis, signupsIn(lastWeek))})`);
  const past = [1, 2, 3, 4].map((n) => prevWeek(thisWeek, n));
  lines.push(`Last 4 weeks: ${past.map((w) => `${shortDate(w)}: ${signupsIn(w)}`).join(", ")}`);
  lines.push("");

  // 3. Free to Pro rate
  const total = accounts.length;
  const rate = pct(pro, total);
  let rateLine = `Free to Pro rate: ${rate}% (${pro} of ${total} accounts, target ${TARGET_RATE}%)`;
  if (stripe) {
    const totalLast = accounts.filter(([, a]) => weekKey(a.createdAt) < thisWeek).length;
    const rateLast = pct(pro - stripe.newThis + stripe.cancelThis, totalLast);
    const d = Math.round((rate - rateLast) * 10) / 10;
    rateLine += d === 0 ? ", same as last week" : `, ${d > 0 ? "+" : ""}${d} pts vs last week`;
  }
  lines.push(rateLine);
  lines.push("");

  // 4 and 5. Active users and upgrade views
  if (events) {
    lines.push(`Active users this week: ${events.this.active} (${delta(events.this.active, events.last.active)})`);
    lines.push(`Upgrade page views: ${events.this.upgradeViews} (${delta(events.this.upgradeViews, events.last.upgradeViews)})`);
    lines.push(`Locked card pop-ups: ${events.this.paywallViews} (${delta(events.this.paywallViews, events.last.paywallViews)})`);
    lines.push(`Upgrade button taps: ${events.this.upgradeClicks} (${delta(events.this.upgradeClicks, events.last.upgradeClicks)})`);
  } else {
    lines.push("Active users and upgrade views: unavailable (app_events can't be read; run the grant in supabase-migration-owner-report.sql)");
  }

  lines.push("");
  lines.push(`Week of ${shortDate(thisWeek)}, Monday to Sunday Eastern. Your admin account is left out.`);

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
