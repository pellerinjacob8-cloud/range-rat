import type { User } from "@supabase/supabase-js";
import { isInAppBrowser } from "@/lib/pwa";
import { supabase } from "@/lib/supabase";

// Continue with Google, for signing up and signing in. Google sends the golfer
// back to the screen they left, and AuthGate takes it from there: a new
// account goes to the last signup step, an existing one goes home.

type ReturnPath = "/login" | "/onboarding/signup";

// Google comes back with an error in the address when the golfer cancels or
// something fails. Read as the app loads, before the router or Supabase can
// change the address. Email links report errors the same way on other screens.
let returnError: string | null = (() => {
  if (typeof window === "undefined") return null;
  const { pathname, search, hash } = window.location;
  if (pathname !== "/login" && pathname !== "/onboarding/signup") return null;
  const error = new URLSearchParams(search).get("error") ?? new URLSearchParams(hash.slice(1)).get("error");
  if (!error) return null;
  return error === "access_denied"
    ? "Google sign in was canceled. Try again, or use your email."
    : "Google sign in didn't go through. Try again, or use your email.";
})();

// The message for a failed return, once.
export function takeGoogleError(): string | null {
  const message = returnError;
  returnError = null;
  if (message) window.history.replaceState(window.history.state, "", window.location.pathname);
  return message;
}

// Leaves the app for Google. Only returns a message if it couldn't.
export async function continueWithGoogle(returnTo: ReturnPath): Promise<string | null> {
  // Google refuses sign in there and shows its own error page
  if (isInAppBrowser()) {
    return "Google sign in doesn't work inside this app. Open rangeratapp.com in Safari or Chrome, or use your email.";
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}${returnTo}` },
  });
  return error ? "Couldn't open Google. Check your connection and try again." : null;
}

export function hasGoogle(user: User): boolean {
  const providers: unknown = user.app_metadata?.providers;
  return Array.isArray(providers) && providers.includes("google");
}

// First name from the Google account, to fill in the last signup step.
export function googleFirstName(user: User): string {
  const meta = user.user_metadata ?? {};
  const name = [meta.given_name, meta.full_name, meta.name].find((n) => typeof n === "string" && n.trim());
  return name ? (name as string).trim().split(/\s+/)[0].slice(0, 40) : "";
}
