import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Crosshair } from "lucide-react";
import type { Club } from "@/lib/db";
import { isDialed, loadDialIns, syncDialIns } from "@/lib/dialIn";
import { ROUNDING_LABEL, saveYardRounding, useYardRounding, type YardRounding } from "@/lib/yardRounding";
import { cn } from "@/lib/utils";

// Small pieces shared by the two yardage screens (/yardages from Home and
// Club yardages on Profile): the Exact / Nearest 5 switch and the slim
// Dial in button.

export function RoundingToggle({ className }: { className?: string }) {
  const [rounding] = useYardRounding();
  return (
    <div className={cn("inline-flex rounded-full bg-muted p-1", className)} role="radiogroup" aria-label="Yardage display">
      {(["exact", "five"] as YardRounding[]).map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={rounding === r}
          onClick={() => saveYardRounding(r)}
          className={cn(
            "h-8 rounded-full px-3 text-[12.5px] font-bold transition-colors",
            rounding === r ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
          )}
        >
          {ROUNDING_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

// Slim button into Dial in, with "3 of 12" once the golfer has started.
export function DialInButton({ clubs, className }: { clubs: Club[]; className?: string }) {
  const navigate = useNavigate();
  const [dialIns, setDialIns] = useState(loadDialIns);
  useEffect(() => { syncDialIns().then(setDialIns).catch(() => {}); }, []);
  const done = clubs.filter((c) => isDialed(dialIns, c.id)).length;
  return (
    <button
      type="button"
      onClick={() => navigate({ to: "/dial-in" })}
      className={cn(
        "h-12 rounded-[14px] border border-border bg-card px-4 text-[14px] font-bold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-2 active:bg-muted",
        className,
      )}
    >
      <Crosshair className="h-4 w-4" /> Dial in yardages
      {done > 0 && clubs.length > 0 && (
        <span className="ml-1 text-[12px] font-semibold normal-case tracking-normal text-muted-foreground tabular-nums">
          {done} of {clubs.length}
        </span>
      )}
    </button>
  );
}
