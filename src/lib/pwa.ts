// Shared helpers for the "Add to Home Screen" (PWA install) flow, used by both
// the home install banner and the profile setup checklist.

const INSTALLED_KEY = "rr-pwa-installed";

// True when the app is already running as an installed PWA.
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true
  );
}

// iOS Safari has no beforeinstallprompt; installing is a manual share-menu step.
export function isIOSDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator as any).standalone;
}

// Phones and tablets, where a home screen icon is what brings people back at the range.
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/.test(navigator.userAgent);
}

// "Done" when actually installed (standalone) or the user marked it added.
export function isHomeScreenDone(): boolean {
  if (isStandalone()) return true;
  try {
    return localStorage.getItem(INSTALLED_KEY) === "true";
  } catch {
    return false;
  }
}

// User confirmed they added it (or auto-detected). Permanently suppresses the
// install banner and checks the checklist item.
export function markHomeScreenInstalled(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, "true");
  } catch {}
}

// ---------------------------------------------------------------------------
// Install pop-up after the first finished session.
// Stage "due": queued when the first session finishes. Closing it once moves
// it to "snoozed" (back once after 7 days); closing it again ends it for good.
// Installing (or "I've added it") ends it through isHomeScreenDone().

const PROMPT_KEY = "rr-install-prompt";
const PROMPT_EVENT = "rr-install-prompt";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

type PromptState = { stage: "due" | "snoozed" | "done"; at: number };

function readPromptState(): PromptState | null {
  try {
    const raw = localStorage.getItem(PROMPT_KEY);
    return raw ? (JSON.parse(raw) as PromptState) : null;
  } catch {
    return null;
  }
}

function writePromptState(state: PromptState): void {
  try {
    localStorage.setItem(PROMPT_KEY, JSON.stringify(state));
  } catch {}
}

// Called after a user's first real action (see INSTALL_TRIGGERS in
// trackEvent.ts), or on Home for users who already did one. Only phones in
// the browser, only once per device, and never during onboarding, which has
// its own install step.
export function queueInstallPrompt(): void {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/onboarding")) return;
  if (!isMobileDevice() || isHomeScreenDone() || readPromptState()) return;
  writePromptState({ stage: "due", at: Date.now() });
  window.dispatchEvent(new Event(PROMPT_EVENT));
}

// "due" shows right away; "snoozed" shows again once 7 days have passed.
export function shouldShowInstallPrompt(): boolean {
  if (!isMobileDevice() || isHomeScreenDone()) return false;
  const s = readPromptState();
  if (!s) return false;
  if (s.stage === "due") return true;
  return s.stage === "snoozed" && Date.now() - s.at >= SNOOZE_MS;
}

export function dismissInstallPrompt(): void {
  const s = readPromptState();
  writePromptState({ stage: s?.stage === "due" ? "snoozed" : "done", at: Date.now() });
}

export function onInstallPromptQueued(cb: () => void): () => void {
  window.addEventListener(PROMPT_EVENT, cb);
  return () => window.removeEventListener(PROMPT_EVENT, cb);
}

// Chrome on Android fires beforeinstallprompt once, often before React mounts,
// so it is captured at startup and kept for the pop-up's Install button.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredInstall: BeforeInstallPromptEvent | null = null;
const NATIVE_EVENT = "rr-native-install-ready";

export function initInstallCapture(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e as BeforeInstallPromptEvent;
    window.dispatchEvent(new Event(NATIVE_EVENT));
  });
  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    markHomeScreenInstalled();
  });
}

export function canNativeInstall(): boolean {
  return deferredInstall !== null;
}

export function onNativeInstallReady(cb: () => void): () => void {
  window.addEventListener(NATIVE_EVENT, cb);
  return () => window.removeEventListener(NATIVE_EVENT, cb);
}

// Shows Chrome's own install dialog. Resolves true if the user accepted.
export async function runNativeInstall(): Promise<boolean> {
  const e = deferredInstall;
  if (!e) return false;
  deferredInstall = null; // the event can only be used once
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === "accepted") markHomeScreenInstalled();
    return outcome === "accepted";
  } catch {
    return false;
  }
}

// Instagram, TikTok and Facebook open links in their own browser, which
// can't add to the home screen.
export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|Instagram|TikTok|musical_ly|Bytedance|Line\//i.test(navigator.userAgent);
}

// Safari itself (not Chrome, Firefox or Edge on iPhone).
export function isIOSSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return isIOSDevice() && !isInAppBrowser() && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

// Safari 26 (iOS 26) moved Share into the ... menu at the bottom right.
export function iosSafariVersion(): number | null {
  if (typeof navigator === "undefined") return null;
  const m = navigator.userAgent.match(/Version\/(\d+)/);
  return m ? Number(m[1]) : null;
}
