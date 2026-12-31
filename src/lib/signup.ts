import type { User } from "@supabase/supabase-js";
import { saveHandicapSnapshot, saveProfile } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { takeLandingPath, takeReferralSource } from "@/lib/combineShare";
import { trackBeforeLeaving } from "@/lib/trackEvent";
import { syncEmailVerified } from "@/lib/verifyEmail";

// Signup: Google or email, then one last step (/onboarding/name: first name
// and handicap, both can be skipped), then straight into the app or the shared
// session that brought them.

// True while a signup screen is creating the account or saving the last step.
// AuthGate leaves that screen alone until it finishes.
let busy = false;
export function setSignupBusy(on: boolean): void { busy = on; }
export function isSignupBusy(): boolean { return busy; }

// "14.2" or "+2" (better than scratch, stored as -2). Empty is fine.
export function parseHandicap(raw: string): { valid: boolean; value?: number } {
  const text = raw.trim();
  if (!text) return { valid: true };
  if (!/^\+?\d{1,2}(\.\d+)?$/.test(text)) return { valid: false };
  const n = Math.round(parseFloat(text.replace("+", "")) * 10) / 10;
  const value = text.startsWith("+") && n !== 0 ? -n : n;
  return value >= -10 && value <= 54 ? { valid: true, value } : { valid: false };
}

// Someone who skipped the last step has no name, so this mark on the account
// is what stops AuthGate from asking again, on any device.
export function skippedName(user: User): boolean {
  return user.user_metadata?.name_skipped === true;
}

// Runs from the last step: saves the name and handicap, tells the founder, and
// opens the app. The name is empty when it was skipped. Throws if it can't
// save, so the screen can offer another try.
export async function finishSignup(firstName: string, handicap: number | undefined): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Session expired. Please sign in again.");

  await saveProfile({
    firstName: firstName.trim(),
    lastName: "",
    createdDate: Date.now(),
    ...(handicap !== undefined ? { handicap } : {}),
  });
  if (!firstName.trim()) {
    const { error } = await supabase.auth.updateUser({ data: { name_skipped: true } });
    if (error) throw new Error(error.message);
  }
  if (handicap !== undefined) await saveHandicapSnapshot(handicap).catch(() => {});

  // Sends the welcome email and tells the founder. Fire and forget: the server
  // sends each once, and a 30 minute sweep covers this call failing.
  fetch("/api/notify-signup", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
    keepalive: true,
  }).catch(() => {});
  // Signed up with Google or an emailed code: that already verified the email.
  // AuthContext tries again on the next open if this call is lost.
  void syncEmailVerified();

  // Signed up from a shared link: logged once, as a usage event
  const ref = takeReferralSource();
  if (ref) await trackBeforeLeaving("signup_referred", ref.code ? { source: ref.source, code: ref.code } : { source: ref.source });

  try {
    localStorage.setItem("rangeRat_profile_uid", session.user.id);
    localStorage.setItem("rangeRat_onboarding_complete", "true");
  } catch {}
  // New users from a shared link go straight to the Combine or that session
  window.location.href = takeLandingPath();
}
