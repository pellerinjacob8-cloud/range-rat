import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type IconType = React.ComponentType<{ className?: string }>;

// One card look for the big choices across the app (Start menu, Practice
// areas, Test rows, Home): navy icon tile, tall condensed title, one gray
// line, soft rounded card, big tap target for one hand at the range.

export const CARD_SURFACE = "rounded-[22px] border border-border bg-card";
export const CARD_SUB = "text-[13px] leading-snug text-muted-foreground";
// Light navy tint for a small icon tile, so the card title leads and navy
// stays for the one card a screen wants you to tap (Test tab, Practice tab).
export const SOFT_TILE = "bg-primary/10 text-primary";

export function IconTile({ Icon, size = "md", className }: { Icon: IconType; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center bg-primary text-primary-foreground",
        size === "lg" && "h-12 w-12 rounded-[14px]",
        size === "md" && "h-11 w-11 rounded-[13px]",
        size === "sm" && "h-9 w-9 rounded-[11px]",
        className,
      )}
    >
      <Icon className={size === "sm" ? "h-4 w-4" : "h-5 w-5"} />
    </span>
  );
}

interface NavCardProps {
  Icon: IconType;
  title: string;
  sub?: string;
  // "row": icon, title and line side by side with a chevron. "stack": icon on
  // top, title and line under it (two cards side by side).
  layout?: "row" | "stack";
  trailing?: "right" | "down" | "none";
  // Row layout only: small soft tile and a smaller title, like the Test tab rows.
  compact?: boolean;
  onClick?: () => void;
  to?: string;
  search?: Record<string, unknown>;
  className?: string;
  style?: React.CSSProperties;
  // Name for Show me around to light up (src/lib/tour.ts)
  tour?: string;
}

export function NavCard({ Icon, title, sub, layout = "row", trailing = "right", compact = false, onClick, to, search, className, style, tour }: NavCardProps) {
  const body = layout === "stack" ? (
    <>
      <IconTile Icon={Icon} size="md" />
      <span className="mt-3 type-card">{title}</span>
      {sub && <span className={cn("mt-1", CARD_SUB)}>{sub}</span>}
    </>
  ) : (
    <>
      <IconTile Icon={Icon} size={compact ? "sm" : "lg"} className={compact ? SOFT_TILE : undefined} />
      <span className="min-w-0 flex-1">
        <span className={cn("block", compact ? "type-card-sm" : "type-card")}>{title}</span>
        {sub && <span className={cn("block truncate", compact ? "mt-0.5" : "mt-1", CARD_SUB)}>{sub}</span>}
      </span>
      {trailing === "right" && <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />}
      {trailing === "down" && <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" />}
    </>
  );
  const cls = cn(
    CARD_SURFACE,
    "text-left transition-colors active:bg-muted",
    layout === "stack"
      ? "flex min-w-0 flex-col items-start p-4"
      : compact
        ? "flex w-full min-h-[68px] items-center gap-3 px-4 py-3"
        : "flex w-full min-h-[76px] items-center gap-3.5 p-4",
    className,
  );
  if (to) {
    return (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <Link to={to as any} search={search as any} className={cls} style={style} data-tour={tour}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls} style={style} data-tour={tour}>
      {body}
    </button>
  );
}
