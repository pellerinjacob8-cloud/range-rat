import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionDrill } from "@/lib/drills";
import { BlockList } from "@/components/SessionStart";
import { SimSwitch } from "@/components/SimSwitch";
import { saveSimMode, startSimMode } from "@/lib/simMode";

// A quick look before a test or saved session starts: what it is, how long,
// how it's scored and how you did last time, then Start or Not now. Pops out
// with the same spring, dim and blur as the Start menu. Nothing here changes
// the setup; Range or Sim only picks how the balls are recorded.

export interface PreviewFact {
  label: string;
  value: string;
}

export interface PreviewData {
  eyebrow?: string;
  title: string;
  sub?: string;
  facts: PreviewFact[];
  // "Last 21/30 · Best 24/30"
  history?: string | null;
  // Small tag next to the eyebrow, such as "Free" or "Pro"
  tag?: string;
  blocks?: SessionDrill[];
  // Show the Range or Sim switch (sessions with blocks Sim can measure)
  simSwitch?: boolean;
  startLabel?: string;
  onStart: () => void;
}

// Kept as the last mode used, which is what Start opens with.
function PreviewSim({ blocks }: { blocks: SessionDrill[] }) {
  const [sim, setSim] = useState(() => startSimMode(blocks));
  return (
    <div className="mb-3">
      <SimSwitch full sim={sim} onChange={(on) => { setSim(on); saveSimMode(on); }} />
      <p className="mt-1.5 px-1 text-[13px] text-muted-foreground">
        {sim ? "Type carry and offline for each scored ball." : "Tap Hit or Miss for each scored ball."} You can switch any time.
      </p>
    </div>
  );
}

export function PreviewSheet({ data, onClose }: { data: PreviewData | null; onClose: () => void }) {
  const open = !!data;
  // Keeps the last content on screen while it folds back.
  const last = useRef<PreviewData | null>(data);
  if (data) last.current = data;
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 190);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const d = last.current;
  if (!mounted || !d) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose}>
      <div data-shown={shown} className="rr-start-scrim absolute inset-0 bg-black/40 backdrop-blur-[6px]" />
      <div
        data-shown={shown}
        className="rr-start-panel relative mx-3 mb-[calc(24px+env(safe-area-inset-bottom))] flex w-[calc(100%-24px)] max-w-[406px] max-h-[calc(100dvh-64px)] flex-col overflow-hidden rounded-[28px] bg-background shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={d.title}
      >
        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-h-[40px] min-w-0 items-center gap-2 pt-1">
              {d.eyebrow && <span className="truncate text-primary type-label">{d.eyebrow}</span>}
              {d.tag && (
                <span className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 type-tag",
                  d.tag === "Pro" ? "border border-gold-border bg-gold-bg text-gold" : "bg-muted text-muted-foreground",
                )}>
                  {d.tag}
                </span>
              )}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
          <h2 className="type-card">{d.title}</h2>
          {d.sub && <p className="mt-1.5 text-[15px] leading-snug text-muted-foreground">{d.sub}</p>}

          {d.facts.length > 0 && (
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {d.facts.map((f) => (
                <div key={f.label} className="rounded-[14px] bg-muted/60 px-3 py-2.5">
                  <dt className="text-muted-foreground type-tag">{f.label}</dt>
                  <dd className="mt-0.5 text-[15px] font-semibold leading-snug tabular-nums">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {d.history && (
            <p className="mt-3 text-[13px] font-semibold tabular-nums text-muted-foreground">{d.history}</p>
          )}

          {d.blocks && d.blocks.length > 0 && (
            <div className="mt-4">
              <p className="text-muted-foreground type-label">Blocks</p>
              <BlockList drills={d.blocks} />
            </div>
          )}
        </div>

        <div className="border-t border-border px-5 pt-3 pb-4">
          {d.simSwitch && <PreviewSim blocks={d.blocks ?? []} />}
          <button
            type="button"
            onClick={() => { d.onStart(); onClose(); }}
            className="type-button h-14 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90"
          >
            {d.startLabel ?? "Start"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="type-chip mt-1 h-11 w-full text-muted-foreground active:text-foreground"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

// Rough time on the range: about 50 seconds a full swing, 40 a chip and 30
// a putt, rounded to 5 minutes.
export function roughMinutes(drills: Pick<SessionDrill, "balls" | "unit" | "short">[]): number {
  const secs = drills.reduce((s, d) => {
    if ((d.unit ?? "balls") !== "balls") return s;
    const per = d.short?.kind === "putt" ? 30 : d.short ? 40 : 50;
    return s + d.balls * per;
  }, 0);
  return Math.max(5, Math.round(secs / 60 / 5) * 5);
}

export function minutesLabel(min: number): string {
  return `About ${min} min`;
}
