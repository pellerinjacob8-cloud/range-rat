import { supabase } from "@/lib/supabase";

// Email verification for quick signups. The flag lives in
// profiles.email_verified_at and only the server can set it
// (api/verify-email.ts). Golfers can use the whole app without it.

// verified is null when it couldn't be read. Everything about verifying stays
// hidden then. changed: the account's email isn't the one it started with.
export async function fetchEmailVerified(userId: string): Promise<{ verified: boolean | null; changed: boolean }> {
  const { data, error } = await supabase
    .from("profiles").select("email_verified_at, email_changed_at").eq("id", userId).maybeSingle();
  if (error || !data) return { verified: null, changed: false };
  return { verified: data.email_verified_at !== null, changed: data.email_changed_at !== null };
}

async function call(body: { action: "send" | "change" | "sync"; email?: string }, keepalive = false): Promise<{ verified?: boolean; email?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Please sign in again.");
  const res = await fetch("/api/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
    keepalive,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

export const sendVerifyEmail = () => call({ action: "send" });

export async function changeEmail(email: string) {
  const result = await call({ action: "change", email });
  // The session still carries the old address until it refreshes
  await supabase.auth.refreshSession().catch(() => {});
  return result;
}

// Marks the account verified if a signup code, link or Google already proved
// the email. True once it's marked. If the email was changed outside the app,
// the server sends a verify email to the new address instead, once.
export async function syncEmailVerified(): Promise<boolean> {
  try {
    const { verified, email } = await call({ action: "sync" }, true);
    // Changed somewhere else: refresh so the app shows the new address
    const { data: { session } } = await supabase.auth.getSession();
    if (email && session && email !== session.user.email) await supabase.auth.refreshSession();
    return verified === true;
  } catch { return false; }
}
