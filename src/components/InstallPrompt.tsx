import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { X, Share, SquarePlus, EllipsisVertical, Ellipsis, ArrowDown, Check, Smartphone } from "lucide-react";
import {
  canNativeInstall,
  dismissInstallPrompt,
  iosSafariVersion,
  isAndroidDevice,
  isIOSSafari,
  isInAppBrowser,
  markHomeScreenInstalled,
  onInstallPromptQueued,
  onNativeInstallReady,
  runNativeInstall,
  shouldShowInstallPrompt,
} from "@/lib/pwa";
import { useAuth } from "@/context/AuthContext";
import { isTourOpen } from "@/lib/tour";

function StepNum({ n }: { n: number }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary">
      {n}
    </span>
  );
}

// "Add to Home Screen" pop-up. Shows right after the first real action
// (queueInstallPrompt), or on Home if it was never seen or a week has passed
// since it was closed once. While the email still needs verifying it waits for
// Home, so the done screen only asks for one thing. Never shows when opened
// from the home screen.
export function InstallPrompt() {
  const { pathname } = useLocation();
  const { emailVerified } = useAuth();
  const waitForHome = useRef(false);
  waitForHome.current = emailVerified === false && pathname !== "/";
  const [open, setOpen] = useState(false);
  const [native, setNative] = useState(() => canNativeInstall());

  // Short delay so the results screen lands first.
  const showSoon = () => {
    const t = setTimeout(() => {
      if (shouldShowInstallPrompt() && !isTourOpen()) setOpen(true);
    }, 1200);
    return () => clearTimeout(t);
  };

  useEffect(() => onInstallPromptQueued(() => { if (!waitForHome.current) showSoon(); }), []);
  useEffect(() => onNativeInstallReady(() => setNative(true)), []);
  useEffect(() => {
    if (pathname === "/") return showSoon();
  }, [pathname]);

  if (!open) return null;

  const close = () => {
    dismissInstallPrompt();
    setOpen(false);
  };
  const added = () => {
    markHomeScreenInstalled();
    setOpen(false);
  };
  const install = async () => {
    const accepted = await runNativeInstall();
    setNative(false);
    if (accepted) setOpen(false);
    else close();
  };

  const inApp = isInAppBrowser();
  const safari = isIOSSafari();
  const newSafari = safari && (iosSafariVersion() ?? 0) >= 26;
  const android = isAndroidDevice();
  const showNative = native && android && !inApp;
  // Arrow points at Share in the middle of Safari's bottom bar. Safari 26 can
  // also hide Share under ... at the right, but the page can't tell which
  // layout is on, so the step text covers that case instead.
  const arrow = safari ? "left-1/2 -translate-x-1/2" : null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 backdrop-blur-[6px] px-4" onClick={close}>
      <div
        className={`w-full max-w-sm rounded-[28px] bg-background shadow-2xl p-6 ${arrow ? "mb-24" : "mb-4"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <img src="/brand/icon-rr.png" alt="" className="h-14 w-14 rounded-[14px] border border-border" />
          <button onClick={close} aria-label="Close" className="text-muted-foreground -mr-1 -mt-1 p-1">
            <X className="h-5 w-5" />
          </button>
        </div>
        <h2 className="mt-4 type-card">Put Range Rat on your home screen</h2>
        <p className="mt-2 text-[15px] text-muted-foreground leading-relaxed">
          One tap to open it next time you're at the range.
        </p>

        {showNative ? (
          <button
            onClick={install}
            className="mt-5 h-14 w-full rounded-[14px] bg-primary text-white active:opacity-90 transition-opacity flex items-center justify-center gap-2 type-button"
          >
            <Smartphone className="h-4 w-4" /> Add to Home Screen
          </button>
        ) : (
          <ol className="mt-5 space-y-3.5">
            {inApp ? (
              <>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={1} />
                  <span>Open this page in {android ? "Chrome" : "Safari"} from the app's menu.</span>
                </li>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={2} />
                  <span>Then choose <span className="font-semibold">Add to Home Screen</span>.</span>
                </li>
              </>
            ) : android ? (
              <>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={1} />
                  <span className="flex items-center gap-1.5">
                    Tap the <EllipsisVertical className="h-4 w-4 text-primary" /> menu in your browser.
                  </span>
                </li>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={2} />
                  <span>Choose <span className="font-semibold">Add to Home screen</span> or <span className="font-semibold">Install</span>.</span>
                </li>
              </>
            ) : (
              <>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={1} />
                  <span className="flex flex-wrap items-center gap-1.5">
                    {newSafari ? (
                      <>Tap the <Share className="h-4 w-4 text-primary" /> Share button below. Don't see it? Tap <Ellipsis className="h-4 w-4 text-primary" /> first.</>
                    ) : (
                      <>Tap the <Share className="h-4 w-4 text-primary" /> Share button {safari ? "below" : "in your browser"}.</>
                    )}
                  </span>
                </li>
                <li className="flex items-center gap-3 text-[15px]">
                  <StepNum n={2} />
                  <span className="flex flex-wrap items-center gap-1.5">
                    Choose <span className="font-semibold">Add to Home Screen</span> <SquarePlus className="h-4 w-4 text-primary" />
                  </span>
                </li>
              </>
            )}
          </ol>
        )}

        <p className="mt-5 rounded-[14px] bg-primary/5 px-4 py-3 text-[13px] leading-relaxed text-foreground">
          The App Store app is coming this spring. Add it now and you'll be first to know.
        </p>

        <button
          onClick={added}
          className="mt-4 h-12 w-full rounded-[14px] border border-border bg-card text-foreground active:bg-muted transition-colors flex items-center justify-center gap-2 type-chip"
        >
          <Check className="h-4 w-4" /> I've added it
        </button>
      </div>

      {arrow && (
        <div className={`pointer-events-none absolute bottom-6 ${arrow} flex flex-col items-center text-white`}>
          <Share className="h-5 w-5" />
          <ArrowDown className="mt-1 h-9 w-9 animate-bounce" strokeWidth={2.5} />
        </div>
      )}
    </div>
  );
}
