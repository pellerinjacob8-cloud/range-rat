import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARD_SUB, CARD_SURFACE } from "@/components/NavCard";
import { BUILD_FOR_ME, BUILD_MYSELF } from "@/components/PracticeAreas";

// Top of the Putting Green and Chipping screens: the same two ways to build a
// session as the Practice tab.
export function BuildCards({ onForMe, onMyself, forMeSub }: { onForMe: () => void; onMyself: () => void; forMeSub?: string }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {[{ ...BUILD_FOR_ME, ...(forMeSub ? { sub: forMeSub } : {}), onClick: onForMe }, { ...BUILD_MYSELF, onClick: onMyself }].map(({ label, sub, onClick }) => (
        <button
          key={label}
          type="button"
          onClick={onClick}
          className="flex min-w-0 flex-col rounded-[22px] bg-primary p-4 text-left shadow-[0_12px_30px_-14px_rgba(13,45,90,0.5)]"
        >
          <span className="text-balance type-card text-white">{label}</span>
          <span className="mt-1 text-[13px] leading-snug text-white/70">{sub}</span>
          <span className="mt-auto flex items-center gap-1 pt-4 type-button text-white">
            Start <ChevronRight className="h-5 w-5" />
          </span>
        </button>
      ))}
    </div>
  );
}

// The setups from before the quiz, closed until tapped.
export function MoreOptionsRow({ sub, open, onToggle }: { sub: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn("flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left active:bg-muted", CARD_SURFACE)}
    >
      <span className="min-w-0 flex-1">
        <span className="block type-card-sm">More options</span>
        <span className={cn("mt-0.5 block", CARD_SUB)}>{sub}</span>
      </span>
      <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
    </button>
  );
}
