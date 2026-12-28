import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import type { IncomingMessage, ServerResponse } from "http";
import { ensureSentry, Sentry } from "./_sentry.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-05-27.dahlia" as any,
});

const supabase = createClient(
  process.env.VITE_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function getRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// Throws when the save fails, so the handler answers with an error and Stripe
// sends the event again.
async function setProStatus(userId: string, isPro: boolean): Promise<void> {
  const { data, error } = await supabase
    .from("profiles")
    .update({ is_pro: isPro })
    .eq("id", userId)
    .select("id");

  if (error) throw new Error(`Supabase update failed for user ${userId}: ${error.message}`);
  // Turning Pro off for a deleted account has nothing to update, and that's fine.
  if (isPro && !data?.length) throw new Error(`No profile to mark Pro for user ${userId}`);

  console.log(`[Webhook] User ${userId} Pro status set to ${isPro}`);
}

// What a subscription's status means for Pro. null leaves it as it is:
// past_due is a failed renewal Stripe is still retrying, and incomplete is a
// first payment that never went through.
function proFor(status: Stripe.Subscription.Status): boolean | null {
  if (status === "active" || status === "trialing") return true;
  if (status === "canceled" || status === "unpaid" || status === "paused") return false;
  return null;
}

// Always reads the subscription fresh from Stripe: a retried event can be days
// old, and its copy of the status may be out of date.
async function syncPro(subscriptionId: string, fallbackUserId?: string): Promise<void> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const userId = subscription.metadata?.userId || fallbackUserId;
  if (!userId) {
    console.error(`[Webhook] Subscription ${subscriptionId}: no userId in metadata`);
    return;
  }
  const pro = proFor(subscription.status);
  if (pro === null) {
    console.warn(`[Webhook] Subscription ${subscriptionId} is ${subscription.status}, Pro left as it is for user ${userId}`);
    return;
  }
  await setProStatus(userId, pro);
}

// The subscription an invoice is for. Newer Stripe API versions moved it under
// `parent`; the webhook endpoint's own version decides which shape arrives.
function invoiceSubscriptionId(invoice: any): string | null {
  const sub = invoice.parent?.subscription_details?.subscription ?? invoice.subscription;
  return typeof sub === "string" ? sub : sub?.id ?? null;
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as any;
      const userId = session.metadata?.userId;
      if (!userId) {
        console.error("[Webhook] checkout.session.completed: no userId in metadata");
        break;
      }
      if (session.subscription) await syncPro(session.subscription as string, userId);
      break;
    }

    // Really over: canceled by the member, or by Stripe after the last retry.
    case "customer.subscription.deleted": {
      const userId = event.data.object.metadata?.userId;
      if (userId) await setProStatus(userId, false);
      break;
    }

    case "customer.subscription.paused":
    case "customer.subscription.resumed":
    case "customer.subscription.updated":
      await syncPro(event.data.object.id);
      break;

    case "invoice.payment_succeeded": {
      const invoice = event.data.object as any;
      const subscriptionId = invoiceSubscriptionId(invoice);
      if (subscriptionId) await syncPro(subscriptionId, invoice.metadata?.userId);
      break;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object as any;
      const subscriptionId = invoiceSubscriptionId(invoice);
      // Pro stays on while Stripe has another try scheduled. With none left the
      // renewal has finally failed. Stripe usually cancels the subscription
      // then, but it can be set to leave it past due, so Pro ends here too.
      const lastTry = invoice.next_payment_attempt === null && invoice.billing_reason !== "subscription_create";
      if (!subscriptionId || !lastTry) {
        console.warn(`[Webhook] invoice.payment_failed for subscription ${subscriptionId ?? "unknown"}, Pro left as it is`);
        break;
      }
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const userId = subscription.metadata?.userId;
      if (userId && subscription.status === "past_due") await setProStatus(userId, false);
      break;
    }

    default:
      console.log(`[Webhook] Unhandled event type: ${event.type}`);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();

  if (req.method !== "POST") {
    res.writeHead(405);
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const sig = req.headers["stripe-signature"] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;
  const rawBody = await getRawBody(req);

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err: any) {
    Sentry.captureException(err);
    console.error("Webhook signature verification failed:", err.message);
    res.writeHead(400);
    res.end(JSON.stringify({ error: `Webhook Error: ${err.message}` }));
    return;
  }

  try {
    await handleEvent(event);
  } catch (err) {
    // Anything but a 2xx makes Stripe send the event again (for up to 3 days),
    // so a payment is never lost to a database or network hiccup.
    Sentry.captureException(err);
    console.error(`[Webhook] ${event.type} ${event.id} failed, Stripe will retry:`, err);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Webhook handler failed" }));
    return;
  }

  res.writeHead(200);
  res.end(JSON.stringify({ received: true }));
}
