import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// The pitch, shared by the upgrade page and the Pro pop-up.
export const PRO_HEADLINE = "See if your game is actually getting better.";
export const PRO_SUBLINE = "Free shows you today. Pro shows you the trend.";

// Keep these true to what Pro really unlocks (Free vs Pro in CLAUDE.md).
const PRO_POINTS = [
  { title: "Know what to practice", body: "Built for you sessions and Pro plans" },
  { title: "See if it worked", body: "Stats, test trends and miss patterns over time" },
  { title: "Make it yours", body: "Unlimited custom sessions and tests" },
  { title: "Never lose the thread", body: "Your full practice and round history" },
];

export function ProPoints({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-3.5", className)}>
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
    </div>
  );
}
