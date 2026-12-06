import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/context/AuthContext";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { DispersionTarget } from "@/components/DispersionCircle";
import { rememberTestTakeVisit } from "@/lib/combineShare";
import { ladderRungs, passMark, testDef } from "@/lib/tests";
import { parseTestShare, rememberTestTake, type TestShareSearch } from "@/lib/testShare";
import { cn } from "@/lib/utils";

// Public "Can you beat my score?" card from Share my score on a built in
// test. No sign-in needed (listed with the auth routes in __root.tsx). The
// score comes from the link, so it is never labeled verified. Take the test
// starts the exact same setup on the Test tab, through signup for
// logged-out visitors.
export const Route = createFileRoute("/take")({
  validateSearch: (search: Record<string, unknown>): TestShareSearch => {
    const out: TestShareSearch = {};
    for (const k of ["t", "c", "k", "g", "st", "w", "b", "s", "n"] as const) {
      const v = search[k];
      if (typeof v === "string" || typeof v === "number") out[k] = String(v);
    }
    return out;
  },
  head: () => ({ meta: [{ title: "Can you beat it? | Range Rat" }] }),
  component: TakePage,
});

function TakePage() {
  useForceLightMode();
  const navigate = useNavigate();
  const { session } = useAuth();
  const shared = parseTestShare(Route.useSearch());

  const takeIt = () => {
    if (!shared) { navigate({ to: session ? "/tests" : "/onboarding/welcome" }); return; }
    rememberTestTake(shared.config);
    if (session) { navigate({ to: "/tests", search: { take: "1" } }); return; }
    rememberTestTakeVisit();
    navigate({ to: "/onboarding/signup" });
  };

  const signIn = () => {
    if (shared) { rememberTestTake(shared.config); rememberTestTakeVisit(false); }
    navigate({ to: "/login" });
  };

  if (!shared) {
    return (
      <Frame>
        <h1 className="mt-10 text-center font-display text-[34px] leading-[1.05]">This link isn't working</h1>
        <p className="mt-3 text-center text-[15px] text-muted-foreground">
          It may have been cut off when it was sent. You can still take every Range Rat test on the Test tab.
        </p>
        <div className="flex-1" />
        <Footer label={session ? "Go to tests" : "Get started"} onGo={takeIt} />
      </Frame>
    );
  }

  const { config, hits, total, name } = shared;
  const def = testDef(config.testId);
  const mark = passMark(def, total);
  const passed = hits >= mark;
  const pct = Math.round((hits / total) * 100);
  const setup: string[] =
    config.testId === "ladder"
      ? [`${ladderRungs(config).join(", ")} yds`, `Within ${config.window} yds`, `${total} balls`]
      : config.testId === "fairway"
        ? [config.club, `${config.window} yd fairway`, `${total} balls`]
        : [config.club, `${config.target} yds`, `Within ${config.window} yds`, `${total} balls`];

  return (
    <Frame>
      <p className="mt-8 text-center text-[12px] font-bold uppercase tracking-[0.2em] text-muted-foreground">{def.name}</p>
      <h1 className="mt-3 text-center font-display text-[34px] leading-[1.05]">
        {name ? `${name} scored` : "A friend scored"}
      </h1>
      <p className="mt-1 text-center font-stats text-[96px] leading-none tabular-nums text-primary">
        {hits}<span className="text-muted-foreground/60">/{total}</span>
      </p>
      <div className="mt-3 flex justify-center gap-2">
        <span className={cn(
          "rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em]",
          passed ? "bg-ok/15 text-ok" : "border border-border bg-muted text-muted-foreground",
        )}>
          {passed ? "Passed" : `Pass is ${mark}`}
        </span>
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground tabular-nums">
          {pct}% {config.testId === "fairway" ? "fairways" : "inside"}
        </span>
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card p-4">
        <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Same test, same setup</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {setup.map((s) => (
            <span key={s} className="rounded-full border border-border bg-background px-3 py-1 text-[13px] font-semibold tabular-nums">{s}</span>
          ))}
        </div>
        {config.testId === "stock" && (
          <div className="mt-3">
            <DispersionTarget radius={config.window} yards={config.target ?? undefined} />
          </div>
        )}
      </div>

      <h2 className="mt-7 text-center font-display text-[30px] leading-[1.05]">Can you beat it?</h2>
      <p className="mt-2 text-center text-[15px] text-muted-foreground">
        One tap per ball at the range or on a sim. Free to take.
      </p>

      <div className="flex-1" />
      <Footer label={session ? "Take the test" : "Sign up free to play"} onGo={takeIt} onSignIn={session ? undefined : signIn} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col px-6">
      <div className="mx-auto w-full max-w-[430px] flex flex-col flex-1">
        <div className="pt-12 flex justify-center">
          <img src="/brand/logo-navy-trim.png" alt="Range Rat" className="h-14 w-auto" />
        </div>
        {children}
      </div>
    </div>
  );
}

function Footer({ label, onGo, onSignIn }: { label: string; onGo: () => void; onSignIn?: () => void }) {
  return (
    <div className="pt-6 pb-10">
      <button
        type="button"
        onClick={onGo}
        className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground font-bold text-[15px] uppercase tracking-[0.06em] active:opacity-90"
      >
        {label}
      </button>
      {onSignIn && (
        <p className="mt-4 text-center text-[14px] text-muted-foreground">
          Have an account?{" "}
          <button type="button" onClick={onSignIn} className="text-primary font-semibold p-2 -m-2">Sign in</button>
        </p>
      )}
    </div>
  );
}
