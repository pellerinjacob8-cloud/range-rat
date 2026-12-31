import { randomBytes } from "crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export function hasGoogleIdentity(user: User): boolean {
  return (user.identities ?? []).some((i) => i.provider === "google");
}

// True when the account's email is one Google has checked: a Google sign in is
// attached and it is for this same address. Every attached Google sign in has
// to match, or someone else's could still open the account.
export function googleProvedEmail(user: User): boolean {
  const email = user.email?.toLowerCase();
  return !!email && hasGoogleIdentity(user) && (user.identities ?? []).every((i) =>
    i.provider !== "google"
    || (i.identity_data?.email_verified === true && String(i.identity_data?.email ?? "").toLowerCase() === email));
}

// First name from the Google account, for the welcome email to someone who
// never finished the name step.
export function googleFirstName(user: User): string {
  if (!hasGoogleIdentity(user)) return "";
  const meta = user.user_metadata ?? {};
  const name = [meta.given_name, meta.full_name, meta.name].find((n) => typeof n === "string" && n.trim());
  return name ? String(name).trim().split(/\s+/)[0].slice(0, 40) : "";
}

// How this session signed in, from its token. Only read a token that
// getUser() already accepted: nothing here checks the signature.
function signedInWithOAuth(token: string): boolean {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return Array.isArray(claims.amr) && claims.amr.some((m: unknown) =>
      (typeof m === "string" ? m : (m as { method?: unknown } | null)?.method) === "oauth");
  } catch { return false; }
}

// Google joined an account whose email nobody had proven, so its password may
// belong to someone who signed up with an address that isn't theirs (Supabase
// links those too while Confirm email is off). Swaps the password for a random
// one and signs out every session except the Google one asking. The owner can
// set a new password with Forgot password. Throws if it couldn't finish, so
// the account stays unverified and the next open tries again.
export async function clearUnprovenPassword(supabase: SupabaseClient, user: User, token: string): Promise<void> {
  if (!(user.identities ?? []).some((i) => i.provider === "email")) return;
  const password = `${randomBytes(32).toString("base64url")}aA1!`;

  if (signedInWithOAuth(token)) {
    // Changed as the golfer, which keeps their own session. A change made as
    // the admin can sign them out too, so that is only the fallback.
    const res = await fetch(`${process.env.VITE_SUPABASE_URL}/auth/v1/user`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      const { error } = await supabase.auth.admin.signOut(token, "others");
      if (error) throw new Error(`Old sessions not signed out: ${error.message}`);
      return;
    }
    console.error("clearUnprovenPassword: change as the golfer failed:", res.status);
  }

  // The session asking used the old password, so nobody stays signed in
  const { error } = await supabase.auth.admin.updateUserById(user.id, { password });
  if (error) throw new Error(`Old password not cleared: ${error.message}`);
  const { error: outError } = await supabase.auth.admin.signOut(token, "global");
  // Already signed out by the password change is fine
  if (outError && ![401, 403, 404].includes(outError.status ?? 0)) throw new Error(`Old sessions not signed out: ${outError.message}`);
}
