import { Check } from "lucide-react";
import { MONTHLY_PRICE } from "@/lib/pricing";
import { cn } from "@/lib/utils";

// The pitch, shared by the upgrade page and the Pro pop-up.
export const PRO_HEADLINE = "See if your game is actually getting better.";
export const PRO_SUBLINE = "Free shows you today. Pro shows you the trend.";
// The upgrade card on Home and Profile.
export const PRO_CARD_TITLE = "Unlock Pro features";
export const PRO_CARD_LINE = `Test trends, round stat charts, unlimited saved sessions, and more. From ${MONTHLY_PRICE}/mo.`;

// Keep these true to what Pro really unlocks (Free vs Pro in CLAUDE.md).
const PRO_POINTS = [
  { title: "Know what to practice", body: "Built for you sessions and Pro plans" },
  { title: "See if it worked", body: "Stats, test trends and miss patterns over time" },
  { title: "Make it yours", body: "Save unlimited custom sessions and tests" },
  { title: "Never lose the thread", body: "Every past month and day on your golf calendar" },
];

// Blurred on purpose: a made up trend, labeled as a sample. Compact is the
// shorter one in the pop-up.
export function SampleChart({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-[22px] border border-border bg-card", className)}>
      <div className={cn("pointer-events-none select-none blur-[4px]", compact ? "p-3" : "p-4")} aria-hidden>
        {!compact && <p className="mb-3 text-muted-foreground type-label">Stock Club Test</p>}
        {/* Fixed height: stretches to the column's width without growing taller */}
        <svg viewBox="0 0 300 96" preserveAspectRatio="none" className={cn("block w-full text-primary", compact ? "h-16 [@media(max-height:640px)]:h-8" : "h-24")}>
          {[16, 48, 80].map((y) => <line key={y} x1="0" x2="300" y1={y} y2={y} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          <path d="M0 78 L38 70 L76 74 L114 56 L152 60 L190 42 L228 46 L266 26 L300 18 V96 H0 Z" fill="currentColor" opacity="0.12" />
          <path d="M0 78 L38 70 L76 74 L114 56 L152 60 L190 42 L228 46 L266 26 L300 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-full border border-gold-border bg-gold-bg px-3.5 py-1.5 text-[13px] font-bold text-gold">Sample: your trend over time</span>
      </span>
    </div>
  );
}

// `max`: the pop-up shows the first three so the button stays on screen, and
// drops the small lines on short phones.
export function ProPoints({ max, className }: { max?: number; className?: string }) {
  return (
    <div className={cn("space-y-3.5", className)}>
      {PRO_POINTS.slice(0, max).map((p) => (
        <div key={p.title} className="flex gap-3">
          <div className="mt-0.5 h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Check className="h-3 w-3 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="type-item leading-tight">{p.title}</p>
            <p className={cn("mt-0.5 text-[13px] leading-snug text-muted-foreground", max && "[@media(max-height:640px)]:hidden")}>{p.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
