import { useEffect, useState } from "react";
import { continueWithGoogle } from "@/lib/googleSignIn";
import { isInAppBrowser } from "@/lib/pwa";

// White full width button, logo on the left, label centered. Continue with
// Email on the signup screen uses the same look.
export const CHOICE_BUTTON = "relative flex h-14 w-full items-center justify-center rounded-[14px] border border-border bg-card text-[16px] font-semibold text-foreground disabled:opacity-60 active:bg-muted transition-colors";

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="absolute left-5 h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

// Older in-app browsers have no clipboard API, so fall back to a hidden field.
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;opacity:0";
  document.body.appendChild(field);
  field.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  field.remove();
  return ok;
}

// Google refuses sign in inside the Instagram and TikTok browsers and shows
// its own error page there, so say what to do instead of opening it.
function OpenInBrowserNote({ path }: { path: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => setCopied(await copyText(`${window.location.origin}${path}`));
  return (
    <div role="alert" className="mt-3 rounded-[14px] border border-border bg-card px-4 py-4">
      <p className="text-[15px] leading-snug text-foreground">
        Google sign in doesn't work inside this app. Open Range Rat in Safari or Chrome, or use your email.
      </p>
      <button type="button" onClick={copy} className="mt-3 h-11 w-full rounded-[12px] border border-border bg-background text-foreground type-chip">
        {copied ? "Link copied" : "Copy link"}
      </button>
      <p aria-live="polite" className="text-[13px] text-muted-foreground">
        {copied !== null && <span className="mt-2 block">{copied ? "Now paste it in Safari or Chrome." : "Couldn't copy. Type rangeratapp.com in Safari or Chrome."}</span>}
      </p>
    </div>
  );
}

export function GoogleButton({ returnTo, onError }: { returnTo: "/login" | "/onboarding/signup"; onError: (message: string | null) => void }) {
  const [leaving, setLeaving] = useState(false);
  const [blocked, setBlocked] = useState(false);

  // Back from Google's page can show this screen exactly as it was left
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => { if (e.persisted) setLeaving(false); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const go = async () => {
    onError(null);
    if (isInAppBrowser()) { setBlocked(true); return; }
    setLeaving(true);
    const error = await continueWithGoogle(returnTo);
    if (error) { setLeaving(false); onError(error); }
  };

  return (
    <div>
      <button type="button" onClick={go} disabled={leaving} className={CHOICE_BUTTON}>
        <GoogleLogo />
        {leaving ? "Opening Google…" : "Continue with Google"}
      </button>
      {blocked && <OpenInBrowserNote path={returnTo} />}
    </div>
  );
}
