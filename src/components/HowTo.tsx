import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { GameIntroArt, HowToArt } from "@/components/GameArt";
import { HOW_TO, hasSeenHowTo, markHowToSeen, type HowToGame } from "@/lib/howTo";

// Opens the slides. `pill` is the white "How to play" on a game's picture;
// without it, a small "?" for screens with no picture. With `auto`, the slides
// also open by themselves the first time this phone gets here.
export function HowToButton({ game, auto = false, pill = false, className }: { game: HowToGame; auto?: boolean; pill?: boolean; className?: string }) {
  const [open, setOpen] = useState(() => auto && !hasSeenHowTo(game));
  useEffect(() => { if (open) markHowToSeen(game); }, [open, game]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`How to play ${HOW_TO[game].name}`}
        className={cn(
          pill
            ? "relative inline-flex h-7 items-center gap-1 rounded-full bg-white px-2.5 text-[12px] font-semibold text-[#0D2D5A] shadow-[0_2px_8px_rgba(0,0,0,0.25)] before:absolute before:-inset-2 before:content-[''] active:opacity-90"
            : "inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground active:bg-muted",
          className,
        )}
      >
        <CircleHelp className={pill ? "h-3.5 w-3.5" : "h-5 w-5"} strokeWidth={pill ? 2.4 : 2} />
        {pill && "How to play"}
      </button>
      {/* In the body: the blurred header would trap a fixed sheet inside it */}
      {createPortal(<HowToSheet game={game} open={open} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

// Top of a game's opening screen: name, one plain line and a small picture
export function GameIntro({ game, auto = false }: { game: HowToGame; auto?: boolean }) {
  const info = HOW_TO[game];
  return (
    <div className="pt-2">
      <h1 className="type-title">{info.name}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">{info.line}</p>
      <div className="relative mt-4">
        <GameIntroArt game={game} />
        <div className="absolute right-2 top-2"><HowToButton game={game} auto={auto} pill /></div>
      </div>
    </div>
  );
}

function HowToSheet({ game, open, onClose }: { game: HowToGame; open: boolean; onClose: () => void }) {
  const { name, slides } = HOW_TO[game];
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [index, setIndex] = useState(0);
  // Furthest slide reached: each picture plays once, when it first comes up
  const [reached, setReached] = useState(-1);
  const track = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const isLast = index === slides.length - 1;

  // Same spring in and fold back as the Start menu and the preview
  useEffect(() => {
    if (open) {
      setMounted(true);
      setIndex(0);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setShown(true)); });
      const t = setTimeout(() => setReached(0), 280);
      return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); clearTimeout(t); };
    }
    setShown(false);
    const t = setTimeout(() => { setMounted(false); setReached(-1); }, 190);
    return () => clearTimeout(t);
  }, [open]);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: calm ? "auto" : "smooth" });
  };

  useEffect(() => {
    if (!open || !mounted) return;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(Math.min(slides.length - 1, index + 1));
      if (e.key === "ArrowLeft") go(Math.max(0, index - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, mounted, index, onClose, slides.length]);

  if (!mounted) return null;

  const onScroll = () => {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    const i = Math.max(0, Math.min(slides.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (i !== index) setIndex(i);
    setReached((r) => Math.max(r, i));
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center text-foreground" onClick={onClose}>
      <div data-shown={shown} className="rr-start-scrim absolute inset-0 bg-black/40 backdrop-blur-[6px]" />
      <div
        ref={panel}
        tabIndex={-1}
        data-shown={shown}
        className="rr-start-panel relative mx-3 mb-[calc(24px+env(safe-area-inset-bottom))] flex max-h-[calc(100dvh-64px)] w-[calc(100%-24px)] max-w-[406px] flex-col overflow-y-auto rounded-[28px] bg-background pb-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] outline-none"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`How to play ${name}`}
      >
        <div className="flex items-center justify-between pl-5 pr-3 pt-3">
          <p className="text-primary type-label">How to play</p>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          ref={track}
          onScroll={onScroll}
          className="mt-1 flex shrink-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((s, i) => (
            <div key={s.title} aria-hidden={i !== index} className="w-full shrink-0 snap-center snap-always px-5">
              <HowToArt game={game} slide={i} play={i <= reached ? "play" : "wait"} />
              <h2 className="mt-4 type-card">{i + 1}. {s.title}</h2>
              <p className="mt-1.5 text-[17px] leading-snug text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-center">
          {slides.map((s, i) => (
            <button key={s.title} type="button" onClick={() => go(i)} aria-label={`Slide ${i + 1} of ${slides.length}`} aria-current={i === index} className="flex h-6 items-center px-1">
              <span className={cn("block h-2 rounded-full transition-all", i === index ? "w-5 bg-primary" : "w-2 bg-border")} />
            </button>
          ))}
        </div>
        <div className="mt-3 px-5">
          <button
            type="button"
            onClick={() => (isLast ? onClose() : go(index + 1))}
            className={cn(
              "type-button h-14 w-full rounded-[14px]",
              isLast ? "bg-primary text-primary-foreground active:opacity-90" : "border border-border bg-card active:bg-muted",
            )}
          >
            {isLast ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
