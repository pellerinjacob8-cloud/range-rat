import type { IncomingMessage, ServerResponse } from "http";
import { ensureSentry, Sentry } from "./_sentry.js";
import { getSupabaseAdmin } from "./_config.js";
import { appUrl, escapeHtml, tokenMatches } from "./_email.js";

// Unsubscribe link from the app emails. No login: the link carries the user id
// and an HMAC of it (EMAIL_UNSUBSCRIBE_SECRET), so only the emailed link works.
//   GET  ?u=&t=                      turns emails off and shows a short page
//   POST ?u=&t= (List-Unsubscribe=One-Click)  mail apps' one-click button
//   POST ?u=&t= action=resubscribe   the "Turn emails back on" button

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

function page(res: ServerResponse, status: number, title: string, message: string, form?: string) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin: 0; background: #f4f1ea; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2a37;">
<div style="max-width: 440px; margin: 48px auto; padding: 28px; background: #fff; border-radius: 16px;">
  <p style="margin: 0 0 18px; font-size: 13px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: #0D2D5A;">Range Rat</p>
  <h1 style="margin: 0 0 10px; font-size: 22px;">${escapeHtml(title)}</h1>
  <p style="margin: 0 0 20px; font-size: 16px; line-height: 1.6;">${escapeHtml(message)}</p>
  ${form ?? ""}
  <p style="margin: 20px 0 0; font-size: 14px;"><a href="${appUrl()}/" style="color: #0D2D5A; font-weight: 600;">Open Range Rat</a></p>
</div>
</body></html>`);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ensureSentry();
  if (req.method !== "GET" && req.method !== "POST") {
    res.writeHead(405);
    res.end();
    return;
  }

  const url = new URL(req.url ?? "/", "http://localhost");
  const userId = url.searchParams.get("u") ?? "";
  const token = url.searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !tokenMatches(userId, token)) {
    page(res, 400, "Link not recognized", "This unsubscribe link didn't work. You can turn emails off any time on your Profile in the app.");
    return;
  }

  try {
    const body = req.method === "POST" ? await readBody(req) : "";
    const resubscribe = req.method === "POST" && new URLSearchParams(body).get("action") === "resubscribe";

    const { error } = await getSupabaseAdmin()
      .from("profiles")
      .update({ emails_enabled: resubscribe })
      .eq("id", userId);
    if (error) throw new Error(error.message);

    if (resubscribe) {
      page(res, 200, "Emails are back on", "Thanks! You'll get your weekly recap again.");
      return;
    }
    if (req.method === "POST") {
      // One-click unsubscribe from a mail app: a plain OK is all it needs.
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("Unsubscribed");
      return;
    }
    const action = `/api/email-unsubscribe?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}`;
    page(res, 200, "You're unsubscribed",
      "You won't get recap or reminder emails from Range Rat anymore. You'll still get sign-in codes and account emails.",
      `<form method="post" action="${escapeHtml(action)}">
        <input type="hidden" name="action" value="resubscribe">
        <button type="submit" style="background: #0D2D5A; color: #fff; border: 0; border-radius: 12px; padding: 12px 20px; font-size: 15px; font-weight: 700;">Turn emails back on</button>
      </form>`);
  } catch (err: any) {
    Sentry.captureException(err);
    console.error("email-unsubscribe error:", err);
    page(res, 500, "Something went wrong", "We couldn't update your email settings. Try again, or turn emails off on your Profile in the app.");
  }
}
