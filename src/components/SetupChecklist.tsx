import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { fetchPlayableBag, fetchProfile, fetchYardages } from "@/lib/db";
import { isHomeScreenDone, isMobileDevice, markHomeScreenInstalled } from "@/lib/pwa";
import { InstallSheet } from "@/components/InstallSheet";
import { VerifyEmailPanel } from "@/components/VerifyEmail";

// One "Get started" list for Home and Profile. Hides for good once everything
// but the optional handicap is done, or when it's closed on this device.

export interface SetupStatus { bag: boolean; yardages: boolean; handicap: boolean }

// null until loaded; a failed load just keeps the list hidden. `reload`:
// change it to check again, for example after the bag screen closes.
export function useSetupStatus(reload?: unknown): SetupStatus | null {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([fetchPlayableBag(), fetchYardages(), fetchProfile()])
      .then(([bag, yardages, profile]) => {
        if (!live) return;
        setStatus({
          bag: bag.length > 0,
          yardages: Object.values(yardages).some((y) => y.halfSwing != null || y.threeQuarterSwing != null || y.fullSwing != null),
          handicap: profile?.handicap !== undefined,
        });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [reload]);
  return status;
}

const DISMISSED_KEY = "rr-checklist-dismissed";

interface Step {
  key: string;
  label: string;
  why: string;
  done: boolean;
  optional?: boolean;
  go: () => void;
}

export function SetupChecklist({ status, hasSession, defaultOpen = false, className }: {
  status: SetupStatus | null;
  hasSession: boolean;
  defaultOpen?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const { emailVerified } = useAuth();
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISSED_KEY) === "true"; } catch { return false; }
  });
  const [open, setOpen] = useState(defaultOpen);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [installed, setInstalled] = useState(() => isHomeScreenDone());
  if (dismissed || !status) return null;

  const steps: Step[] = [
    { key: "session", label: "Finish your first session", why: "About 30 minutes at the range", done: hasSession, go: () => navigate({ to: "/practice", search: { start: "quick" } }) },
    ...(emailVerified === null ? [] : [
      { key: "email", label: "Verify your email", why: "So you can always get back in", done: emailVerified, go: () => setVerifyOpen((o) => !o) },
    ]),
    { key: "bag", label: "Set up your bag", why: "Sessions use the clubs you carry", done: status.bag, go: () => navigate({ to: "/onboarding/bag" }) },
    { key: "yardages", label: "Add your yardages", why: "Real targets for every club", done: status.yardages, go: () => navigate({ to: "/profile", search: { view: "yardage" } }) },
    // Only phones have a home screen to add it to
    ...(isMobileDevice() || installed ? [
      { key: "install", label: "Add to Home Screen", why: "One tap away at the range", done: installed, go: () => setInstallOpen(true) },
    ] : []),
    { key: "handicap", label: "Add your handicap", why: "Optional", done: status.handicap, optional: true, go: () => navigate({ to: "/stats", search: { index: true } }) },
  ];
  const counted = steps.filter((s) => !s.optional);
  const doneCount = counted.filter((s) => s.done).length;
  if (doneCount === counted.length) return null;

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISSED_KEY, "true"); } catch {}
  };

  return (
    <div className={cn("relative overflow-hidden rounded-[22px] border border-border bg-card", className)}>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="absolute right-3 top-3 p-1 text-muted-foreground">
        <X className="h-4 w-4" />
      </button>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full py-3.5 pl-4 pr-12 text-left">
        <span className="flex items-center justify-between gap-3">
          <span className="type-card-sm">Get started</span>
          <span className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground tabular-nums">
            {doneCount} of {counted.length} done
            <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")} />
          </span>
        </span>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${(doneCount / counted.length) * 100}%` }} />
        </span>
      </button>
      {open && steps.map((s) => (
        <div key={s.key} className="border-t border-border">
          <button
            type="button"
            onClick={s.go}
            disabled={s.done}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors enabled:active:bg-muted"
          >
            <span className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
              s.done ? "bg-primary text-primary-foreground" : "border-2 border-border",
            )}>
              {s.done && <Check className="h-3.5 w-3.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[15px] font-semibold", s.done && "text-muted-foreground line-through decoration-muted-foreground/40")}>{s.label}</span>
              {!s.done && <span className="block text-[13px] text-muted-foreground">{s.why}</span>}
            </span>
            {!s.done && (s.key === "email"
              ? <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", verifyOpen && "rotate-180")} />
              : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />)}
          </button>
          {s.key === "email" && !s.done && verifyOpen && <VerifyEmailPanel className="pb-3.5 pl-[52px] pr-4" />}
        </div>
      ))}
      <InstallSheet
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        onMarkInstalled={() => { markHomeScreenInstalled(); setInstalled(true); setInstallOpen(false); }}
      />
    </div>
  );
}
