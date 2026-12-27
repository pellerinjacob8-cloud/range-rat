import { cn } from "@/lib/utils";

// Range or Sim, the same switch on the builder, the preview sheet, shared
// links and at the top of a running session. `full` fills its row; the small
// one sits next to the Guided and Checklist switch.
export function SimSwitch({ sim, onChange, full = false }: { sim: boolean; onChange: (on: boolean) => void; full?: boolean }) {
  return (
    <div
      className={cn("rounded-full bg-muted p-1", full ? "grid grid-cols-2 gap-1" : "flex w-fit")}
      role="tablist"
      aria-label="Where you're hitting"
    >
      {([false, true] as const).map((on) => (
        <button
          key={String(on)}
          type="button"
          role="tab"
          aria-selected={sim === on}
          onClick={() => { if (sim !== on) onChange(on); }}
          className={cn(
            "rounded-full type-chip transition-colors",
            full ? "h-9" : "h-8 px-3.5",
            sim !== on ? "text-muted-foreground"
              : full ? "bg-primary text-primary-foreground shadow-sm" : "bg-background text-foreground shadow-sm",
          )}
        >
          {on ? (full ? "Sim / launch monitor" : "Sim") : "Range"}
        </button>
      ))}
    </div>
  );
}
