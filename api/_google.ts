import type { User } from "@supabase/supabase-js";

// True when the account's email is one Google has checked: a Google sign in is
// attached and it is for this same address.
export function googleProvedEmail(user: User): boolean {
  const email = user.email?.toLowerCase();
  return !!email && (user.identities ?? []).some((i) =>
    i.provider === "google"
    && i.identity_data?.email_verified === true
    && String(i.identity_data?.email ?? "").toLowerCase() === email);
}

// First name from the Google account. Used for the welcome email, which goes
// out before the golfer reaches the name step.
export function googleFirstName(user: User): string {
  if (!(user.identities ?? []).some((i) => i.provider === "google")) return "";
  const meta = user.user_metadata ?? {};
  const name = [meta.given_name, meta.full_name, meta.name].find((n) => typeof n === "string" && n.trim());
  return name ? String(name).trim().split(/\s+/)[0].slice(0, 40) : "";
}
