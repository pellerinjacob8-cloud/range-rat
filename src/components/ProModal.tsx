import { useEffect } from "react";
import { X, Zap } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { track } from "@/lib/trackEvent";
import { foundingPrice, foundingSpots, foundingTerm, useFoundingOffer } from "@/lib/foundingOffer";
import { MONTHLY_PRICE, YEARLY_PRICE, YEARLY_SAVING } from "@/lib/pricing";
import { PRO_HEADLINE, PRO_SUBLINE, ProPoints } from "@/components/ProPoints";

interface ProModalProps {
  open: boolean;
  onClose: () => void;
  // Why it opened, for a locked feature. Without it the pop-up shows the
  // upgrade page's line.
  reason?: string;
  // Usage events: which Pro feature was asked for. Defaults to the current screen.
  feature?: string;
}

export function ProModal({ open, onClose, reason, feature }: ProModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const founding = useFoundingOffer();

  useEffect(() => {
    if (open) track("paywall_viewed", { feature: feature ?? pathname });
    // Once per opening, not on every route or prop change while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleUpgrade = () => {
    if (!user) { navigate({ to: "/login" }); return; }
    navigate({ to: "/upgrade" });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="max-h-[calc(100dvh-32px)] w-full max-w-[430px] overflow-y-auto rounded-[28px] bg-background p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 bg-gold-bg border border-gold-border text-gold rounded-full px-3 py-1 type-chip">
            <Zap className="h-3 w-3" />
            Range Rat Pro
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground p-2 -mr-2">
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="type-title">{PRO_HEADLINE}</h2>
        <p className="mt-3 text-[15px] text-muted-foreground leading-relaxed">{reason ?? PRO_SUBLINE}</p>

        <ProPoints className="my-6" />

        <button
          type="button"
          onClick={handleUpgrade}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 transition-opacity type-button"
        >
          Go Pro
        </button>

        {founding ? (
          <p className="mt-3 text-center text-[13px] text-muted-foreground">
            <span className="font-semibold text-gold">Founding member: {foundingPrice(founding)}/mo {foundingTerm(founding)}.</span>
            {foundingSpots(founding) ? ` ${foundingSpots(founding)}.` : ""} Cancel anytime.
          </p>
        ) : (
          <p className="mt-3 text-center text-[13px] text-muted-foreground">
            {YEARLY_PRICE}/yr <span className="font-semibold text-gold">(save {YEARLY_SAVING})</span> or {MONTHLY_PRICE}/mo. Cancel anytime.
          </p>
        )}
      </div>
    </div>
  );
}
