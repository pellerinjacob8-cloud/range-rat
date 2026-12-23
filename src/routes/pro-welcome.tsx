import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Crown, Flag, Sparkles, Target } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NavCard } from "@/components/NavCard";
import { VerifyEmailPanel } from "@/components/VerifyEmail";

export const Route = createFileRoute("/pro-welcome")({
  component: ProWelcomePage,
});

const CHECK_EVERY_MS = 2000;
const GIVE_UP_AFTER = 15; // about 30 seconds

// Stripe sends new members here after checkout. Pro turns on when Stripe's
// webhook lands, usually within a couple of seconds, so this waits for it
// before showing anything that would open a paywall.
function ProWelcomePage() {
  const navigate = useNavigate();
  const { user, isPro, emailVerified, refreshProStatus } = useAuth();
  const [checks, setChecks] = useState(0);
  const refresh = useRef(refreshProStatus);
  refresh.current = refreshProStatus;
  const waiting = !!user && !isPro && checks < GIVE_UP_AFTER;

  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => {
      refresh.current().catch(() => {}).finally(() => setChecks((c) => c + 1));
    }, checks === 0 ? 0 : CHECK_EVERY_MS);
    return () => clearTimeout(t);
  }, [waiting, checks]);

  if (!user || !isPro) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
        {!user ? (
          <>
            <h1 className="type-title">Sign in to use Pro</h1>
            <p className="mt-3 max-w-xs text-[15px] text-muted-foreground">Use the account you upgraded with.</p>
            <button type="button" onClick={() => navigate({ to: "/login" })} className="mt-8 h-14 w-full max-w-xs rounded-[14px] bg-primary text-primary-foreground type-button">
              Sign in
            </button>
          </>
        ) : waiting ? (
          <div role="status">
            <div className="mx-auto h-8 w-8 rounded-full border-[2.5px] border-border border-t-primary animate-spin" />
            <h1 className="mt-6 type-title">Turning on Pro</h1>
            <p className="mt-3 text-[15px] text-muted-foreground">This takes a few seconds.</p>
          </div>
        ) : (
          <>
            <h1 className="type-title">Pro isn't showing yet</h1>
            <p className="mt-3 max-w-xs text-[15px] text-muted-foreground">
              If you just paid, it can take a minute. Still nothing? Write to{" "}
              <a href="mailto:support@rangeratapp.com" className="font-semibold text-primary">support@rangeratapp.com</a> and we'll fix it.
            </p>
            <button type="button" onClick={() => setChecks(0)} className="mt-8 h-14 w-full max-w-xs rounded-[14px] bg-primary text-primary-foreground type-button">
              Check again
            </button>
            <button type="button" onClick={() => navigate({ to: "/" })} className="mt-3 py-2 text-[13px] font-semibold text-muted-foreground">
              Go to Home
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-6 pb-10 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto w-full max-w-[430px]">
        <div className="pt-14 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold-border bg-gold-bg">
            <Crown className="h-8 w-8 text-gold" />
          </div>
          <h1 className="mt-5 type-title">You're Pro</h1>
          <p className="mt-2 text-[15px] text-muted-foreground">Thanks for backing Range Rat. Here's where to start.</p>
        </div>

        <div className="mt-8 space-y-2.5">
          <NavCard compact Icon={Flag} title="Log your last round" sub="Built for you uses it to plan your practice" to="/stats" search={{ log: true }} />
          <NavCard compact Icon={Sparkles} title="Built for you session" sub="Shaped by the last round you logged" to="/practice" search={{ open: "range" }} />
          <NavCard compact Icon={Target} title="Run a Pro plan" sub="Start with Scoring day, 50 to 150 yards" to="/practice" search={{ open: "range", plan: "scoring" }} />
        </div>

        {emailVerified === false && (
          <div className="mt-6 rounded-[22px] border border-border bg-card p-4">
            <p className="type-card-sm">Verify your email</p>
            <VerifyEmailPanel className="mt-1" />
          </div>
        )}

        <button type="button" onClick={() => navigate({ to: "/" })} className="mt-8 h-14 w-full rounded-[14px] bg-primary text-primary-foreground type-button">
          Go to Home
        </button>
      </div>
    </div>
  );
}
