import { useState } from "react";
import { Link, useRouter, useLocation } from "@tanstack/react-router";
import { BarChart3, ChevronLeft, CircleHelp, Crosshair, Home, Menu, Plus, Target, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { loadProfileName } from "@/lib/profile";
import { StartSheet } from "@/components/StartSheet";
import { startTour } from "@/lib/tour";
import { useCollapseOnScroll } from "@/hooks/useCollapseOnScroll";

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
  /** Where Back goes, instead of the page this one was opened from */
  backTo?: "/games" | "/play";
  hideTabBar?: boolean;
  // Small extra button next to the avatar (a game's "?")
  headerAction?: React.ReactNode;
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

export function AppShell({ children, showBack = false, onBack, backTo, hideTabBar = false, headerAction }: AppShellProps) {
  const router = useRouter();
  const location = useLocation();
  const [startOpen, setStartOpen] = useState(false);
  const initial = (loadProfileName()[0] ?? "").toUpperCase();
  const onProfile = location.pathname.startsWith("/profile");
  // Scrolled down: the tabs fold into one round button, Start stays beside it.
  const [collapsed, expand] = useCollapseOnScroll(location.pathname, hideTabBar || startOpen);

  function isActive(href: string, also: readonly string[]) {
    if (href === "/") return location.pathname === "/";
    return [href, ...also].some((p) => location.pathname.startsWith(p));
  }

  // Screens outside the four tabs still need an icon on the round button.
  const onTab = tabs.some((t) => isActive(t.href, t.also));
  const OtherIcon = onProfile ? User : Menu;

  return (
    <div data-menu-collapsed={collapsed} className="min-h-screen bg-background text-foreground flex flex-col">
      {/* The safe area padding lives on the sticky header, so its background
          covers the iPhone status bar while scrolling instead of the page
          showing through under the time and battery. */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-[430px] items-center justify-between px-4 h-[52px]">
          {/* Left, back chevron or logo */}
          <div className="flex items-center">
            {showBack ? (
              <button
                onClick={() => onBack ? onBack() : backTo ? router.navigate({ to: backTo }) : router.history.back()}
                aria-label="Back"
                className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-primary active:bg-muted"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : (
              <RRLogo className="h-8 w-auto" />
            )}
          </div>

          {/* Right, Show me around (Home only) and Profile */}
          <div className="flex items-center gap-1">
            {location.pathname === "/" && (
              <button
                type="button"
                onClick={() => startTour("home")}
                aria-label="Show me around"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground active:bg-muted"
              >
                <CircleHelp className="h-5 w-5" />
              </button>
            )}
            {headerAction}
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
        // Expanded: a full width bar. Collapsed: the bar shrinks into a round
        // button with the current tab's icon on the left, and Start slides to
        // the right (`rr-tabbar` in styles.css). While the Start menu is open
        // the bar rises above its dimmed backdrop and fades out, leaving only
        // the Start button (now an X) to close it.
        <nav
          aria-label="Main"
          data-collapsed={collapsed}
          data-start-open={startOpen}
          className={cn("rr-tabbar", startOpen ? "z-[60]" : "z-40")}
        >
          {/* The bar's background. Collapsed, it is the round button. */}
          <button
            type="button"
            onClick={() => { if (collapsed) expand(); }}
            aria-label="Show the menu"
            aria-hidden={!collapsed}
            tabIndex={collapsed ? 0 : -1}
            className="rr-tabbar-shell"
          >
            {!onTab && <OtherIcon size={22} strokeWidth={2} className="rr-tabbar-other text-primary" />}
          </button>
          <div className="rr-tabbar-row">
            {tabs.map(({ href, label, Icon, also }, i) => {
              const active = isActive(href, also);
              // The big Start button sits in the middle slot, between Practice and Test
              const slot = i < 2 ? i : i + 1;
              return (
                <Link
                  key={href}
                  to={href}
                  data-active={active}
                  data-tour={`tab-${label.toLowerCase()}`}
                  tabIndex={collapsed || startOpen ? -1 : undefined}
                  aria-hidden={collapsed || startOpen}
                  style={{ "--slot": slot } as React.CSSProperties}
                  className="rr-tabbar-tab"
                >
                  <Icon
                    size={22}
                    strokeWidth={active ? 2 : 1.6}
                    className={active ? "text-primary" : "text-muted-foreground"}
                  />
                  <span
                    className={cn(
                      "rr-tabbar-label text-[11px] uppercase tracking-[0.05em]",
                      active ? "font-bold text-primary" : "font-semibold text-muted-foreground"
                    )}
                  >
                    {label}
                  </span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setStartOpen((o) => !o)}
              aria-label={startOpen ? "Close" : "Start practice or log a round"}
              aria-expanded={startOpen}
              className="rr-tabbar-start"
            >
              <span data-tour="start" className={cn("flex h-[63px] w-[63px] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_24px_-8px_rgba(13,45,90,0.6)] ring-4 transition-[box-shadow] duration-200", startOpen || collapsed ? "ring-transparent" : "ring-background")}>
                <Plus
                  className={cn("h-7 w-7 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]", startOpen && "rotate-[135deg]")}
                  strokeWidth={2.4}
                />
              </span>
              <span className="rr-tabbar-label text-[11px] font-bold uppercase tracking-[0.05em] text-primary">Start</span>
            </button>
          </div>
        </nav>
      )}
      <StartSheet open={startOpen} fromRight={collapsed} onClose={() => setStartOpen(false)} />
    </div>
  );
}
