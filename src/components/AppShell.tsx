import { useState } from "react";
import { Link, useRouter, useLocation } from "@tanstack/react-router";
import { BarChart3, ChevronLeft, Crosshair, Home, Plus, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadProfileName } from "@/lib/profile";
import { StartSheet } from "@/components/StartSheet";

function RRLogo({ className }: { className?: string }) {
  const cls = className ?? "h-8 w-auto";
  return (
    <>
      <img src="/brand/logo-navy-trim.png" alt="Range Rat" className={`${cls} dark:hidden`} />
      <img src="/brand/logo-white-solid.png" alt="Range Rat" className={`${cls} hidden dark:block`} />
    </>
  );
}

interface AppShellProps {
  children: React.ReactNode;
  showBack?: boolean;
  onBack?: () => void;
  hideTabBar?: boolean;
}

// `also`: other screens that belong to the tab (the Combine lives under Test;
// Games and Random Practice sit under Practice). The center Start button sits
// between Practice and Test; Profile is the avatar at the top right.
const tabs = [
  { href: "/", label: "Home", Icon: Home, also: [] },
  { href: "/practice", label: "Practice", Icon: Target, also: ["/chipping", "/round-warmup", "/games", "/play", "/custom-session", "/dial-in"] },
  { href: "/tests", label: "Test", Icon: Crosshair, also: ["/combine"] },
  { href: "/stats", label: "Stats", Icon: BarChart3, also: [] },
] as const;

export function AppShell({ children, showBack = false, onBack, hideTabBar = false }: AppShellProps) {
  const router = useRouter();
  const location = useLocation();
  const [startOpen, setStartOpen] = useState(false);
  const initial = (loadProfileName()[0] ?? "").toUpperCase();
  const onProfile = location.pathname.startsWith("/profile");

  function isActive(href: string, also: readonly string[]) {
    if (href === "/") return location.pathname === "/";
    return [href, ...also].some((p) => location.pathname.startsWith(p));
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* The safe area padding lives on the sticky header, so its background
          covers the iPhone status bar while scrolling instead of the page
          showing through under the time and battery. */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[430px] items-center justify-between px-4 h-[52px]">
          {/* Left, back chevron or logo */}
          <div className="flex items-center">
            {showBack ? (
              <button
                onClick={() => onBack ? onBack() : router.history.back()}
                aria-label="Back"
                className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-primary active:bg-muted"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : (
              <RRLogo className="h-8 w-auto" />
            )}
          </div>

          {/* Right, Profile */}
          <Link
            to="/profile"
            aria-label="Profile"
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-full font-display text-[17px] leading-none transition-opacity active:opacity-70",
              onProfile ? "bg-primary text-primary-foreground ring-2 ring-primary/30 ring-offset-2 ring-offset-background" : "bg-primary/10 text-primary",
            )}
          >
            {initial || <span className="text-[13px] font-bold">Me</span>}
          </Link>
        </div>
      </header>

      <main
        className={cn(
          "mx-auto w-full max-w-[430px] flex-1 px-4 pt-4",
          hideTabBar
            ? "pb-8"
            : "pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
        )}
      >
        {children}
      </main>

      {!hideTabBar && (
        // While the Start menu is open the bar rises above its dimmed backdrop
        // and fades out, leaving only the Start button (now an X) to close it.
        <nav
          className={cn(
            "fixed bottom-0 left-0 right-0 border-t transition-[background-color,border-color] duration-200",
            startOpen
              ? "z-[60] border-transparent bg-transparent"
              : "z-40 border-border bg-background/94 backdrop-blur-md",
          )}
        >
          <div className="mx-auto flex w-full max-w-[430px] items-end justify-around pt-2 pb-[calc(18px+env(safe-area-inset-bottom))]">
            {tabs.map(({ href, label, Icon, also }, i) => {
              const active = isActive(href, also);
              const tab = (
                <Link
                  key={href}
                  to={href}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-1 transition-opacity duration-200 active:opacity-60",
                    startOpen && "pointer-events-none opacity-0",
                  )}
                >
                  <Icon
                    size={22}
                    strokeWidth={active ? 2 : 1.6}
                    className={active ? "text-primary" : "text-muted-foreground"}
                  />
                  <span
                    className={cn(
                      "text-[11px] uppercase tracking-[0.05em]",
                      active ? "font-bold text-primary" : "font-semibold text-muted-foreground"
                    )}
                  >
                    {label}
                  </span>
                </Link>
              );
              // The big Start button goes between Practice and Test
              return i !== 2 ? tab : (
                <div key="start" className="contents">
                  <div className="flex min-w-0 flex-1 justify-center">
                    <button
                      type="button"
                      onClick={() => setStartOpen((o) => !o)}
                      aria-label={startOpen ? "Close" : "Start practice or log a round"}
                      aria-expanded={startOpen}
                      className="-mt-6 flex flex-col items-center gap-0.5 active:opacity-80"
                    >
                      <span className={cn("flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_24px_-8px_rgba(13,45,90,0.6)] ring-4 transition-[box-shadow] duration-200", startOpen ? "ring-transparent" : "ring-background")}>
                        <Plus
                          className={cn("h-7 w-7 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]", startOpen && "rotate-[135deg]")}
                          strokeWidth={2.4}
                        />
                      </span>
                      <span className={cn("text-[11px] font-bold uppercase tracking-[0.05em] text-primary transition-opacity duration-200", startOpen && "opacity-0")}>Start</span>
                    </button>
                  </div>
                  {tab}
                </div>
              );
            })}
          </div>
        </nav>
      )}
      <StartSheet open={startOpen} onClose={() => setStartOpen(false)} />
    </div>
  );
}
