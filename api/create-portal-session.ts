import type { IncomingMessage, ServerResponse } from "http";
import type Stripe from "stripe";
import { ensureSentry, Sentry } from "./_sentry.js";
import { getStripe, getSupabaseAdmin, missingEnv } from "./_config.js";

type Admin = ReturnType<typeof getSupabaseAdmin>;

// The Stripe customer this account may manage. An email alone proves nothing
// (an unverified account can switch to any free address), so a customer
// counts when one of its subscriptions was bought by this account. Anything
// else, such as a subscription without our userId, needs a verified email.
async function findCustomer(stripe: Stripe, supabase: Admin, userId: string, email: string): Promise<string | null> {
  let first: string | null = null;
  let own: string | null = null;
  // Checkout can create a new customer each time: prefer the one with a live plan
  for await (const customer of stripe.customers.list({ email, limit: 100 })) {
    first ??= customer.id;
    for await (const sub of stripe.subscriptions.list({ customer: customer.id, status: "all", limit: 100 })) {
      if (sub.metadata?.userId !== userId) continue;
      if (sub.status !== "canceled" && sub.status !== "incomplete_expired") return customer.id;
      own ??= customer.id;
    }
  }
  if (own || !first) return own;
  const { data, error } = await supabase
    .from("profiles").select("email_verified_at, verified_email").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  // For this same address: it can change while the calls above run
  return data?.email_verified_at && data.verified_email === email.toLowerCase() ? first : null;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();
  res.setHeader("Content-Type", "application/json");

  if (req.method !== "POST") {
    res.writeHead(405);
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  // Fail loud and clear if the deployment is missing a required secret, rather
  // than crashing at module load with an opaque FUNCTION_INVOCATION_FAILED.
  const missing = missingEnv();
  if (missing.length) {
    console.error("Portal misconfigured, missing env:", missing.join(", "));
    res.writeHead(503);
    res.end(JSON.stringify({ error: "Server configuration error" }));
    return;
  }

  try {
    const stripe = getStripe();
    const supabase = getSupabaseAdmin();

    // Authenticate the caller from their Supabase JWT.
    const authHeader = req.headers["authorization"] || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "Not authenticated" }));
      return;
    }

    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user || !user.email) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "Invalid session" }));
      return;
    }

    const customer = await findCustomer(stripe, supabase, user.id, user.email);
    if (!customer) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "No subscription found for this account." }));
      return;
    }

    const session = await stripe.billingPortal.sessions.create({
      customer,
      return_url: `${process.env.VITE_APP_URL || "https://www.rangeratapp.com"}/profile`,
    });

    res.writeHead(200);
    res.end(JSON.stringify({ url: session.url }));
  } catch (err: any) {
    Sentry.captureException(err);
    console.error("Portal error:", err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Something went wrong" }));
  }
}
