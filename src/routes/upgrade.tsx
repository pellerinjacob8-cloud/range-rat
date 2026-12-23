import { createFileRoute, useNavigate, useRouter, Link } from "@tanstack/react-router";
import { track } from "@/lib/trackEvent";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, Clock, Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { startCheckout, PRICES } from "@/lib/stripe";
import { foundingDeadline, foundingPrice, foundingSpots, foundingTerm, useFoundingOffer } from "@/lib/foundingOffer";

export const Route = createFileRoute("/upgrade")({
  component: UpgradePage,
});

// Keep these true to what Pro really unlocks (Free vs Pro in CLAUDE.md).
const PRO_POINTS = [
  { title: "Know what to practice", body: "Built for you sessions and Pro plans" },
  { title: "See if it worked", body: "Stats, test trends and miss patterns over time" },
  { title: "Make it yours", body: "Unlimited custom sessions and tests" },
  { title: "Never lose the thread", body: "Your full practice and round history" },
];

// Blurred on purpose: a made up trend, labeled as a sample.
function SampleChart() {
  return (
    <div className="relative mt-7 overflow-hidden rounded-[22px] border border-border bg-card">
      <div className="pointer-events-none select-none p-4 blur-[4px]" aria-hidden>
        <p className="text-muted-foreground type-label">Stock Club Test</p>
        <svg viewBox="0 0 300 96" className="mt-3 block w-full text-primary">
          {[16, 48, 80].map((y) => <line key={y} x1="0" x2="300" y1={y} y2={y} className="stroke-border" strokeWidth="1" />)}
          <path d="M0 78 L38 70 L76 74 L114 56 L152 60 L190 42 L228 46 L266 26 L300 18 V96 H0 Z" fill="currentColor" opacity="0.12" />
          <path d="M0 78 L38 70 L76 74 L114 56 L152 60 L190 42 L228 46 L266 26 L300 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-full border border-gold-border bg-gold-bg px-3.5 py-1.5 text-[13px] font-bold text-gold">Sample: your trend over time</span>
      </span>
    </div>
  );
}

function UpgradePage() {
  const navigate = useNavigate();
  const router = useRouter();
  const { user, isPro } = useAuth();
  const [plan, setPlan] = useState<"monthly" | "yearly">("yearly");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const founding = useFoundingOffer();
  const pickedPlan = useRef(false);
  const choosePlan = (p: "monthly" | "yearly") => { pickedPlan.current = true; setPlan(p); };

  // While founding spots are open, monthly is the deal, so start there.
  useEffect(() => {
    if (founding && !pickedPlan.current) setPlan("monthly");
  }, [founding]);

  const handleUpgrade = async () => {
    if (!user) { navigate({ to: "/login" }); return; }
    setLoading(true);
    setError(null);
    track("upgrade_clicked", { plan });
    try {
      await startCheckout(plan === "monthly" ? PRICES.monthly : PRICES.yearly);
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  };

  if (isPro) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
        <div className="w-16 h-16 rounded-full bg-gold-bg border border-gold-border flex items-center justify-center mb-5">
          <Zap className="h-8 w-8 text-gold" />
        </div>
        <h1 className="type-title mb-3">You're Pro!</h1>
        <p className="text-[15px] text-muted-foreground max-w-xs mb-8">
          You have full access to all Range Rat Pro features.
        </p>
        <button
          onClick={() => navigate({ to: "/" })}
          className="h-14 w-full max-w-xs rounded-[14px] bg-primary text-primary-foreground type-button"
        >
          Go to App
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 pt-[env(safe-area-inset-top)]">

      {/* Header */}
      <div className="pt-6 flex items-center">
        <button
          onClick={() => router.history.back()}
          className="text-muted-foreground -ml-1 p-1"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
      </div>

      {/* Hero */}
      <div className="mt-6 text-center">
        <div className="inline-flex items-center gap-1.5 bg-gold-bg border border-gold-border text-gold rounded-full px-3 py-1 mb-4 type-chip">
          <Zap className="h-3 w-3" />
          Range Rat Pro
        </div>
        <h1 className="type-title">See if your game is actually getting better.</h1>
        <div className="mx-auto mt-4 h-[2px] w-11 rounded-full bg-gold-line opacity-80" />
        <p className="mt-4 text-[15px] text-muted-foreground leading-relaxed max-w-xs mx-auto">
          Free shows you today. Pro shows you the trend.
        </p>
      </div>

      <SampleChart />

      {/* What Pro adds */}
      <div className="mt-6 space-y-3.5">
        {PRO_POINTS.map((p) => (
          <div key={p.title} className="flex gap-3">
            <div className="mt-0.5 h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Check className="h-3 w-3 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="type-item leading-tight">{p.title}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{p.body}</p>
            </div>
          </div>
        ))}
        <div className="flex gap-3">
          <div className="mt-0.5 h-5 w-5 rounded-full border border-gold-border bg-gold-bg flex items-center justify-center shrink-0">
            <Clock className="h-3 w-3 text-gold" />
          </div>
          <div className="min-w-0">
            <p className="type-item leading-tight">Coming soon</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">On course tracking that turns your rounds into your next session</p>
          </div>
        </div>
      </div>

      {/* Founding member offer */}
      {founding && (
        <div className="mt-8 rounded-[22px] border border-gold-border bg-gold-bg px-4 py-3.5">
          <p className="text-gold type-label">Founding member</p>
          <p className="mt-1 type-item leading-snug">
            {foundingPrice(founding)}/mo {foundingTerm(founding)}
          </p>
          <p className="mt-0.5 text-[13px] text-muted-foreground leading-snug">
            Applied at checkout, no code needed.{foundingSpots(founding) ? ` ${foundingSpots(founding)}.` : ""}
          </p>
        </div>
      )}

      {/* Plan toggle */}
      <div className={`${founding ? "mt-5" : "mt-8"} grid grid-cols-2 gap-2.5`}>
        <button
          onClick={() => choosePlan("monthly")}
          className={`rounded-[22px] border p-4 text-left transition-all relative ${
            plan === "monthly"
              ? "border-primary bg-primary/5"
              : "border-border bg-card"
          }`}
        >
          {founding && (
            <div className="absolute -top-2.5 right-3 bg-gold text-white px-2 py-0.5 rounded-full type-tag">
              Founding
            </div>
          )}
          <p className="text-muted-foreground mb-1 type-label">Monthly</p>
          {founding ? (
            <p className="font-stats text-[28px] leading-none">
              {foundingPrice(founding)}{" "}
              <span className="text-[15px] text-muted-foreground line-through">$4.99</span>
            </p>
          ) : (
            <p className="font-stats text-[28px] leading-none">$4.99</p>
          )}
          <p className="text-[13px] text-muted-foreground mt-1">per month</p>
        </button>

        <button
          onClick={() => choosePlan("yearly")}
          className={`rounded-[22px] border p-4 text-left transition-all relative ${
            plan === "yearly"
              ? "border-primary bg-primary/5"
              : "border-border bg-card"
          }`}
        >
          <div className="absolute -top-2.5 right-3 bg-gold text-white px-2 py-0.5 rounded-full type-tag">
            Save 17%
          </div>
          <p className="text-muted-foreground mb-1 type-label">Yearly</p>
          <p className="font-stats text-[28px] leading-none">$49.99</p>
          <p className="text-[13px] text-muted-foreground mt-1">per year</p>
        </button>
      </div>

      <div className="flex-1" />

      {/* CTA */}
      <div className="pb-10 pt-6">
        {error && (
          <div className="mb-4 rounded-[12px] bg-destructive/10 border border-destructive/20 px-4 py-3">
            <p className="text-[13px] font-semibold text-destructive">{error}</p>
          </div>
        )}

        <button
          onClick={handleUpgrade}
          disabled={loading}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground disabled:opacity-40 active:opacity-90 transition-opacity type-button"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Loading…
            </span>
          ) : "Go Pro"}
        </button>

        <p className="mt-3 text-center text-[13px] text-muted-foreground">
          {plan === "yearly"
            ? "$49.99/yr"
            : founding
              ? `${foundingPrice(founding)}/mo ${foundingTerm(founding)}${founding.months == null ? "" : ", then $4.99/mo"}`
              : "$4.99/mo"}. Cancel anytime.
        </p>
        {plan === "monthly" && founding && foundingDeadline(founding) && (
          <p className="mt-1 text-center text-[13px] font-semibold text-gold">
            Founding price ends {foundingDeadline(founding)}
          </p>
        )}
        <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
          By subscribing you agree to our{" "}
          <Link to="/terms" className="underline">Terms</Link>{" "}and{" "}
          <Link to="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  );
}
