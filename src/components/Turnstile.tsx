import { useCallback, useEffect, useRef } from "react";

// Cloudflare Turnstile, the bot check on signup, sign in and password reset.
// Mostly invisible: it only shows a box when Cloudflare wants a tap. Off until
// VITE_TURNSTILE_SITE_KEY is set in Vercel. Supabase checks the token once
// captcha protection is on there.

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

const api = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;

let loading: Promise<TurnstileApi | null> | null = null;
function loadTurnstile(): Promise<TurnstileApi | null> {
  if (!loading) {
    loading = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = SCRIPT;
      script.async = true;
      script.onload = () => resolve(api() ?? null);
      // Blocked or offline: allow another try next time
      script.onerror = () => { loading = null; script.remove(); resolve(null); };
      document.head.appendChild(script);
    });
  }
  return loading;
}

// Render `widget` near the submit button, then await getToken() right before
// each auth call (a token works once). Gives undefined when the check is off
// or couldn't run; Supabase then decides, see captchaMessage.
export function useTurnstile() {
  const box = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const settle = useRef<((token: string | undefined) => void) | null>(null);

  useEffect(() => { if (SITE_KEY) void loadTurnstile(); }, []);

  // A screen can hide its form and show it again without unmounting (sign in,
  // Forgot password, back). The old box is gone then, so drop its widget and
  // end any check still waiting on it; the next getToken renders a new one.
  const attach = useCallback((el: HTMLDivElement | null) => {
    if (!el) {
      settle.current?.(undefined);
      settle.current = null;
      if (widgetId.current) api()?.remove(widgetId.current);
      widgetId.current = null;
    }
    box.current = el;
  }, []);

  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!SITE_KEY) return undefined;
    const turnstile = await loadTurnstile();
    if (!turnstile || !box.current) return undefined;
    const done = (token?: string) => { settle.current?.(token); settle.current = null; };
    return new Promise((resolve) => {
      settle.current = resolve;
      if (widgetId.current) {
        turnstile.reset(widgetId.current);
      } else {
        widgetId.current = turnstile.render(box.current!, {
          sitekey: SITE_KEY,
          execution: "execute",
          appearance: "interaction-only",
          callback: (token: string) => done(token),
          "error-callback": () => { done(); return true; },
          "timeout-callback": () => done(),
        });
      }
      turnstile.execute(widgetId.current);
    });
  }, []);

  return { widget: SITE_KEY ? <div ref={attach} className="flex justify-center" /> : null, getToken };
}

// Supabase's captcha errors, in plain words.
export function captchaMessage(message: string): string {
  return /captcha/i.test(message)
    ? "We couldn't check that you're human. Reload the page and try again."
    : message;
}
