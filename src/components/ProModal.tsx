import { useEffect, useState } from "react";
import { X, Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { track } from "@/lib/trackEvent";
import { startCheckout, PRICES } from "@/lib/stripe";
import { foundingPrice, foundingSpots, foundingTerm, useFoundingOffer } from "@/lib/foundingOffer";
import { MONTHLY_PRICE } from "@/lib/pricing";
import { PRO_HEADLINE, PRO_SUBLINE, ProPoints, SampleChart } from "@/components/ProPoints";

interface ProModalProps {
  open: boolean;
  onClose: () => void;
  // Why it opened, for a locked feature. Without it the pop-up shows the
  // upgrade page's line.
  reason?: string;
  // Usage events: which Pro feature was asked for. Defaults to the current screen.
  feature?: string;
}

// A short version of the upgrade page that keeps golfers where they were. Go
// Pro opens Stripe checkout on the monthly plan; yearly and the rest are on
// /upgrade.
export function ProModal({ open, onClose, reason, feature }: ProModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const founding = useFoundingOffer();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keeps the line on screen while the pop-up slides away
  const [line, setLine] = useState(reason);
  useEffect(() => { if (open) setLine(reason); }, [open, reason]);

  useEffect(() => {
    if (open) track("paywall_viewed", { feature: feature ?? pathname });
    // Once per opening, not on every route or prop change while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) {
      setError(null);
      setMounted(true);
      // Two frames so the closed state paints first and the slide can play.
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 190);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    // Back from Stripe can restore this page as it was, still loading
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setLoading(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pageshow", onShow);
    };
  }, [open, onClose]);

  if (!mounted) return null;

  const goPro = async () => {
    if (!user) { navigate({ to: "/login" }); return; }
    setLoading(true);
    setError(null);
    track("upgrade_clicked", { plan: "monthly", from: "popup" });
    try {
      await startCheckout(PRICES.monthly);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open checkout. Please try again.");
      setLoading(false);
    }
  };

  const spots = founding ? foundingSpots(founding) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div data-shown={shown} onClick={onClose} className="rr-start-scrim absolute inset-0 bg-black/40 backdrop-blur-[6px]" />
      <div
        data-shown={shown}
        role="dialog"
        aria-modal="true"
        aria-label="Range Rat Pro"
        className="rr-pro-panel relative flex max-h-[calc(100dvh-12px)] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[28px] bg-background shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] sm:max-h-[calc(100dvh-32px)] sm:rounded-[28px]"
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-1.5 bg-gold-bg border border-gold-border text-gold rounded-full px-3 py-1 type-chip">
              <Zap className="h-3 w-3" />
              Range Rat Pro
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-9 w-9 items-center justify-center text-muted-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{line ?? PRO_SUBLINE}</p>
          <h2 className="mt-1.5 type-card">{PRO_HEADLINE}</h2>
          <SampleChart compact className="mt-3" />
          <ProPoints max={3} className="mt-4 space-y-2.5 [@media(max-height:640px)]:mt-3 [@media(max-height:640px)]:space-y-1.5" />
        </div>

        {/* Pinned, so the price and button show on any screen */}
        <div className="shrink-0 px-5 pt-4 pb-[calc(12px+env(safe-area-inset-bottom))] text-center sm:pb-4">
          <p className="text-[13px] leading-snug text-muted-foreground">
            {founding ? (
              <>
                <span className="font-semibold text-gold">Founding member: {foundingPrice(founding)}/mo {foundingTerm(founding)}</span>
                {founding.months == null ? "" : `, then ${MONTHLY_PRICE}/mo`}.{spots ? ` ${spots}.` : ""} Cancel anytime.
              </>
            ) : `${MONTHLY_PRICE}/mo. Cancel anytime.`}
          </p>
          {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-destructive">{error}</p>}
          <button
            type="button"
            onClick={goPro}
            disabled={loading}
            className="mt-2.5 h-14 w-full rounded-[14px] bg-primary text-primary-foreground disabled:opacity-40 active:opacity-90 transition-opacity type-button"
          >
            {loading ? "Opening checkout…" : "Go Pro"}
          </button>
          <button type="button" onClick={() => navigate({ to: "/upgrade" })} className="mt-1 px-3 py-2 text-[13px] font-semibold text-primary">
            See yearly and more
          </button>
          <p className="text-[11px] leading-snug text-muted-foreground">
            By subscribing you agree to our{" "}
            <Link to="/terms" className="text-primary font-semibold">Terms</Link>{" "}and{" "}
            <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
