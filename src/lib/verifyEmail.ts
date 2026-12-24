import { supabase } from "@/lib/supabase";

// Email verification for quick signups. The flag lives in
// profiles.email_verified_at and only the server can set it
// (api/verify-email.ts). Golfers can use the whole app without it.

// null: unknown, or supabase-migration-quick-signup.sql hasn't run. Everything
// about verifying stays hidden then.
export async function fetchEmailVerified(userId: string): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("profiles").select("email_verified_at").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  return data.email_verified_at !== null;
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

// Marks the account verified if a signup code or link already proved the
// email. True once it's marked.
export function syncEmailVerified(): Promise<boolean> {
  return call({ action: "sync" }, true).then((r) => r.verified === true).catch(() => false);
}
