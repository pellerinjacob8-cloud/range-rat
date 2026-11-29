import { Link, useRouter, useLocation } from "@tanstack/react-router";
import { ChevronLeft, Crosshair, Flag, Home, Target, User } from "lucide-react";
import { cn } from "@/lib/utils";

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

// `also`: other screens that belong to the tab (the Combine lives under Test,
// Random Practice under Games)
const tabs = [
  { href: "/", label: "Home", Icon: Home, also: [] },
  { href: "/practice", label: "Practice", Icon: Target, also: ["/chipping", "/round-warmup"] },
  { href: "/tests", label: "Test", Icon: Crosshair, also: ["/combine"] },
  { href: "/games", label: "Games", Icon: Flag, also: ["/play"] },
  { href: "/profile", label: "Profile", Icon: User, also: [] },
] as const;

export function AppShell({ children, showBack = false, onBack, hideTabBar = false }: AppShellProps) {
  const router = useRouter();
  const location = useLocation();

  function isActive(href: string, also: readonly string[]) {
    if (href === "/") return location.pathname === "/";
    return [href, ...also].some((p) => location.pathname.startsWith(p));
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col pt-[env(safe-area-inset-top)]">
      <header className="sticky top-0 z-30 border-b border-border bg-background/86 backdrop-blur-md">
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
        <nav className="fixed bottom-0 left-0 right-0 z-40 bg-background/94 backdrop-blur-md border-t border-border">
          <div className="mx-auto flex w-full max-w-[430px] items-end justify-around pt-2 pb-[calc(18px+env(safe-area-inset-bottom))]">
            {tabs.map(({ href, label, Icon, also }) => {
              const active = isActive(href, also);
              return (
                <Link
                  key={href}
                  to={href}
                  className="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-1 transition-opacity active:opacity-60"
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
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
