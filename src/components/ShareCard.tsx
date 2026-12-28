import { Share } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARD_SUB, CARD_SURFACE, IconTile, SOFT_TILE } from "@/components/NavCard";
import type { ShareMoment } from "@/lib/shareMoment";

const MOMENT_LABEL: Record<ShareMoment, string> = {
  best: "New best",
  pass: "You passed",
  first: "First session done",
};

// Sends the session as a link. A quiet row most days, the navy card when
// there is something to show off.
export function ShareCard({ moment, onShare, className }: { moment: ShareMoment | null; onShare: () => void; className?: string }) {
  if (!moment) {
    return (
      <button
        type="button"
        onClick={onShare}
        className={cn(CARD_SURFACE, "flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-muted", className)}
      >
        <IconTile Icon={Share} size="sm" className={SOFT_TILE} />
        <span className="min-w-0 flex-1">
          <span className="block type-card-sm">Share this session</span>
          <span className={cn("mt-0.5 block truncate", CARD_SUB)}>Send a friend the same blocks</span>
        </span>
      </button>
    );
  }
  return (
    <div className={cn("w-full rounded-[22px] bg-primary p-5 text-left shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)]", className)}>
      <p className="text-white/70 type-label">{MOMENT_LABEL[moment]}</p>
      <p className="mt-1 text-white type-card">Share this session</p>
      <p className="mt-1.5 text-[15px] leading-snug text-white/70">Send a friend the same blocks and see how they do.</p>
      <button
        type="button"
        onClick={onShare}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-white text-[#0D2D5A] transition-opacity active:opacity-90 type-button"
      >
        <Share className="h-4 w-4" /> Share
      </button>
    </div>
  );
}
