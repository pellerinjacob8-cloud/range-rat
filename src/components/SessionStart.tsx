import { useState } from "react";
import { ChevronDown, ListChecks, Play, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionDrill } from "@/lib/drills";
import { clubTitle } from "@/lib/practicePlan";
import { loadRunMode, saveRunMode, type RunMode } from "@/lib/runMode";
import { useYardRounding } from "@/lib/yardRounding";
import { ruleTag, shortTag } from "@/lib/shortGame";

// Two ways to start a session: Guided (one block at a time) or Checklist
// (the whole session on one screen). The last choice is filled in.
export function StartButtons({
  onStart,
  disabled = false,
  className,
  size = "md",
}: {
  onStart: (mode: RunMode) => void;
  disabled?: boolean;
  className?: string;
  size?: "md" | "lg";
}) {
  const [last] = useState<RunMode>(loadRunMode);
  const start = (mode: RunMode) => {
    saveRunMode(mode);
    onStart(mode);
  };
  const btn = (mode: RunMode, label: string, Icon: typeof Play) => (
    <button
      type="button"
      onClick={() => start(mode)}
      disabled={disabled}
      className={cn(
        "type-button flex items-center justify-center gap-1.5 rounded-[14px] disabled:opacity-60",
        size === "lg" ? "h-14 rounded-[14px]" : "py-3",
        last === mode
          ? "bg-primary text-primary-foreground active:opacity-90"
          : "border border-primary/40 bg-background text-primary active:bg-muted",
      )}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      {btn("guided", "Guided", Play)}
      {btn("checklist", "Checklist", ListChecks)}
    </div>
  );
}

// Dropdown on a saved session card: its blocks, without running it.
export function BlockPreview({ drills }: { drills: SessionDrill[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-1 text-[13px] font-bold text-primary"
      >
        {open ? "Hide blocks" : "Show blocks"}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <BlockList drills={drills} />
      )}
    </div>
  );
}

export function BlockList({ drills }: { drills: SessionDrill[] }) {
  const [, roundYds] = useYardRounding();
  return (
        <ol className="mt-2 divide-y divide-border rounded-[12px] border border-border bg-background animate-in fade-in duration-200">
          {drills.map((d, i) => {
            const unit = d.unit ?? "balls";
            const oneShot = d.score && d.balls === 1;
            return (
              <li key={d.id || i} className="flex gap-2.5 px-3 py-2.5">
                <span className="w-4 shrink-0 pt-0.5 text-center font-stats text-[14px] text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate type-item">
                      {d.short ? (d.short.kind === "putt" ? "Putt" : d.club) : clubTitle(d)}
                      {d.short
                        ? <span className="font-semibold text-muted-foreground"> · {shortTag(d.short)}</span>
                        : d.random
                        ? <span className="font-semibold text-muted-foreground"> · random {roundYds(d.random.min)} to {roundYds(d.random.max)} yds</span>
                        : d.yards ? <span className="font-semibold text-muted-foreground"> · {roundYds(d.yards)} yds</span> : null}
                    </p>
                    <p className="shrink-0 text-[13px] font-semibold tabular-nums text-muted-foreground">
                      {d.balls} {unit === "balls" ? (d.balls === 1 ? "ball" : "balls") : unit}
                    </p>
                  </div>
                  {d.drillName && <p className="truncate text-[13px] text-muted-foreground">{d.drillName}</p>}
                  {d.score && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-bold text-gold">
                      <Target className="h-3 w-3" />
                      {oneShot ? "One shot" : `Pass ${d.score.need} of ${d.balls}`}
                      {ruleTag(d.score, d.short) ? ` · ${ruleTag(d.score, d.short)}` : ""}
                      {d.score.target ? ` · ${d.score.target}` : ""}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
  );
}
