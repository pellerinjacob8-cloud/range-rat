import type { ReactNode } from "react";
import { Plus, Zap } from "lucide-react";

// The dashed "build your own" card at the top of a list: Build a test on the
// Test tab and Build a new session in My sessions. One look for both.
export function BuildRow({ label, sub, locked = false, onClick }: {
  label: string; sub: ReactNode; locked?: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-[22px] border-2 border-dashed border-border px-4 py-4 text-left active:bg-muted"
    >
      <span className="flex items-center gap-2 type-item">
        {locked ? <Zap className="h-4 w-4 text-gold" /> : <Plus className="h-4 w-4 text-primary" />}
        {label}
      </span>
      <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{sub}</span>
    </button>
  );
}
