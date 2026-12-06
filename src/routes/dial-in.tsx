import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Lock, Plus, Ruler, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProModal } from "@/components/ProModal";
import { useAuth } from "@/context/AuthContext";
import { fetchBag, fetchYardages, type Club, type YardageMap } from "@/lib/db";
import { sortForYardages } from "@/lib/clubOrder";
import {
  MAX_SHOTS, MIN_SHOTS, SWINGS, computeStock, historyFor, isDialed, latestDraft, loadDialIns, loadDraft, saveDialIn, saveDraft,
  swingInfo, syncDialIns, type DialIn, type Swing,
} from "@/lib/dialIn";
import { useYardRounding } from "@/lib/yardRounding";
import { track } from "@/lib/trackEvent";
import { cn } from "@/lib/utils";

// Dial in yardages: a guided walk through the bag, shortest club to longest.
// Each club takes 6 or more shots; the average of the good ones is saved as
// the club's stock carry right away, so the golfer can stop any time.
export const Route = createFileRoute("/dial-in")({
  head: () => ({
    meta: [
      { title: "Range Rat: Dial in yardages" },
      { name: "description", content: "Hit a few shots with each club and get stock yardages you can trust." },
    ],
  }),
  component: DialInPage,
});

const BAG_KEY = "rangeRat_bag";
const YARDAGE_KEY = "rangeRat_yardages";

function readLocal<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T) ?? fallback; }
  catch { return fallback; }
}

type View = { kind: "list" } | { kind: "club"; clubId: string; swing: Swing };

function DialInPage() {
  const navigate = useNavigate();
  const [clubs, setClubs] = useState<Club[]>(() => sortForYardages(readLocal<Club[]>(BAG_KEY, [])));
  const [yardages, setYardages] = useState<YardageMap>(() => readLocal<YardageMap>(YARDAGE_KEY, {}));
  const [dialIns, setDialIns] = useState<DialIn[]>(loadDialIns);
  const [view, setView] = useState<View>({ kind: "list" });

  useEffect(() => {
    fetchBag().then((b) => { if (b.length > 0) setClubs(sortForYardages(b)); }).catch(() => {});
    fetchYardages().then((y) => { if (Object.keys(y).length > 0) setYardages(y); }).catch(() => {});
    syncDialIns().then(setDialIns).catch(() => {});
  }, []);

  const dialedCount = clubs.filter((c) => isDialed(dialIns, c.id)).length;
  const nextClub = clubs.find((c) => !isDialed(dialIns, c.id));
  const draft = latestDraft();
  const draftClub = draft ? clubs.find((c) => c.id === draft.clubId) : undefined;

  const openClub = (clubId: string, swing: Swing = "full") => {
    setView({ kind: "club", clubId, swing });
    window.scrollTo({ top: 0 });
  };

  if (view.kind === "club") {
    const index = clubs.findIndex((c) => c.id === view.clubId);
    const club = clubs[index];
    if (club) {
      return (
        <ClubView
          key={`${club.id}-${view.swing}`}
          club={club}
          index={index}
          total={clubs.length}
          swing={view.swing}
          yardages={yardages}
          dialIns={dialIns}
          nextClub={clubs.slice(index + 1).find((c) => !isDialed(dialIns, c.id)) ?? clubs.find((c) => c.id !== club.id && !isDialed(dialIns, c.id))}
          onSwing={(s) => openClub(club.id, s)}
          onSaved={(record, y) => {
            setYardages(y);
            setDialIns((list) => [...list, record]);
          }}
          onOpenClub={openClub}
          onBack={() => setView({ kind: "list" })}
        />
      );
    }
  }

  const pct = clubs.length ? (dialedCount / clubs.length) * 100 : 0;
  const allDone = clubs.length > 0 && !nextClub;
  const resume = draftClub ?? nextClub;

  return (
    <AppShell showBack>
      <div className="pb-10">
        <p className="pt-2 text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Yardages</p>
        <h1 className="mt-2 font-display text-[42px] leading-[0.98] tracking-[-0.01em]">Dial in yardages.</h1>
        <p className="mt-3 text-[15px] leading-snug text-muted-foreground">
          Know exactly how far each club carries. Hit a few shots, we drop the mishits and save a stock number you can trust.
        </p>

        {clubs.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-border bg-card p-6 text-center">
            <Ruler className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 font-display text-[24px] leading-tight">Set up your bag first</p>
            <p className="mt-1 text-[14px] text-muted-foreground">Pick the clubs you carry, then come back to dial them in.</p>
            <button
              type="button"
              onClick={() => navigate({ to: "/profile", search: { view: "bag" } })}
              className="mt-5 h-12 w-full rounded-[14px] bg-primary text-primary-foreground font-bold text-[14px] uppercase tracking-[0.06em] active:opacity-90"
            >
              Set up your bag
            </button>
          </div>
        ) : (
          <>
            {/* Progress */}
            <div className="mt-6 rounded-[22px] border border-border bg-card p-4">
              <div className="flex items-baseline justify-between">
                <p className="text-[14px] font-bold">
                  {allDone ? "Every club dialed in" : `${dialedCount} of ${clubs.length} clubs dialed in`}
                </p>
                <p className="text-[13px] font-semibold tabular-nums text-muted-foreground">{Math.round(pct)}%</p>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all duration-500 ease-out" style={{ width: `${pct}%` }} />
              </div>
              {resume && (
                <button
                  type="button"
                  onClick={() => {
                    if (dialedCount === 0 && !draftClub) track("dial_in_started", { clubs: clubs.length });
                    openClub(resume.id, draftClub && draft ? draft.swing : "full");
                  }}
                  className="mt-4 h-14 w-full rounded-[14px] bg-primary text-primary-foreground text-[15px] font-bold active:opacity-90"
                >
                  {draftClub ? `Pick up with ${resume.name}` : dialedCount === 0 ? `Start with ${resume.name}` : `Next: ${resume.name}`}
                </button>
              )}
            </div>

            {dialedCount === 0 && !draftClub && (
              <ul className="mt-4 space-y-2.5 px-1">
                {[
                  ["Any club, any swing", "Tap one below, or go shortest to longest."],
                  [`${MIN_SHOTS} shots each`, "Type each carry. Mishits are dropped for you."],
                  ["Stop any time", "Every club saves the moment you finish it."],
                ].map(([title, sub]) => (
                  <li key={title} className="flex gap-3">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={3} />
                    <span className="text-[14px] leading-snug">
                      <span className="font-bold">{title}.</span> <span className="text-muted-foreground">{sub}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* Clubs */}
            <p className="mt-7 text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Your clubs</p>
            <div className="mt-3 overflow-hidden rounded-[22px] border border-border bg-card">
              {clubs.map((c, i) => (
                <ClubRow
                  key={c.id}
                  club={c}
                  first={i === 0}
                  yardages={yardages}
                  dialIns={dialIns}
                  isNext={!draftClub && c.id === nextClub?.id}
                  onOpen={(s) => openClub(c.id, s)}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate({ to: "/profile", search: { view: "yardage" } })}
              className="mt-5 flex w-full items-center justify-between rounded-[18px] border border-border bg-card px-4 py-3.5 text-left active:bg-muted"
            >
              <span>
                <span className="block text-[15px] font-bold">Quick setup</span>
                <span className="block text-[12.5px] text-muted-foreground">Already know your numbers? Type them in, about a minute.</span>
              </span>
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </button>
          </>
        )}
      </div>
    </AppShell>
  );
}

function ClubRow({ club, first, yardages, dialIns, isNext, onOpen }: {
  club: Club;
  first: boolean;
  yardages: YardageMap;
  dialIns: DialIn[];
  isNext: boolean;
  onOpen: (s: Swing) => void;
}) {
  const [, roundYds] = useYardRounding();
  const dialed = isDialed(dialIns, club.id);
  const y = yardages[club.id];
  return (
    <div className={cn("px-4 py-3", !first && "border-t border-border")}>
      <button type="button" onClick={() => onOpen("full")} className="flex w-full min-w-0 items-center gap-3 text-left">
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2",
            dialed ? "border-primary bg-primary text-primary-foreground" : isNext ? "border-primary" : "border-border",
          )}
        >
          {dialed && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-semibold">{club.name}</span>
          <span className="block text-[12.5px] text-muted-foreground tabular-nums">
            {dialed ? "Full swing dialed in" : y?.fullSwing ? "Typed in, not dialed yet" : isNext ? "Up next" : "Not yet"}
          </span>
        </span>
      </button>
      {/* Any swing, straight in: no full swing needed first */}
      <div className="mt-2 grid grid-cols-3 gap-1.5 pl-10">
        {SWINGS.map((s) => {
          const v = y?.[s.col];
          const done = historyFor(dialIns, club.id, s.key).length > 0;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onOpen(s.key)}
              aria-label={`Dial in ${club.name} ${s.long}`}
              className={cn(
                "flex h-10 items-center justify-between rounded-[10px] border px-2.5 active:bg-muted",
                done ? "border-primary/40 bg-primary/[0.05]" : "border-border",
              )}
            >
              <span className="text-[12px] font-bold text-muted-foreground">{s.label}</span>
              <span className={cn("font-stats text-[20px] leading-none tabular-nums", done ? "text-primary" : v ? "text-foreground" : "text-muted-foreground/40")}>
                {v ? roundYds(v) : "--"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── One club ────────────────────────────────────────────────────────────────

function ClubView({ club, index, total, swing, yardages, dialIns, nextClub, onSwing, onSaved, onOpenClub, onBack }: {
  club: Club;
  index: number;
  total: number;
  swing: Swing;
  yardages: YardageMap;
  dialIns: DialIn[];
  nextClub?: Club;
  onSwing: (s: Swing) => void;
  onSaved: (record: DialIn, y: YardageMap) => void;
  onOpenClub: (clubId: string, s?: Swing) => void;
  onBack: () => void;
}) {
  const { isPro } = useAuth();
  const [, roundYds] = useYardRounding();
  const [proOpen, setProOpen] = useState(false);
  const info = swingInfo(swing);
  const [shots, setShots] = useState<string[]>(() => {
    const d = loadDraft(club.id, swing);
    if (d) return d.length >= MIN_SHOTS ? d : [...d, ...Array(MIN_SHOTS - d.length).fill("")];
    return Array(MIN_SHOTS).fill("");
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<DialIn | null>(null);
  const [prevCarry, setPrevCarry] = useState<number | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (!saved) saveDraft(club.id, swing, shots);
  }, [shots, club.id, swing, saved]);

  // Valid shots in order, and which typed box each one came from.
  const parsed = shots.map((s) => {
    const n = parseInt(s, 10);
    return Number.isFinite(n) && n >= 1 && n <= 400 ? n : null;
  });
  const validIdx = parsed.map((n, i) => (n === null ? -1 : i)).filter((i) => i >= 0);
  const result = useMemo(() => computeStock(parsed.filter((n): n is number => n !== null)), [shots]); // eslint-disable-line react-hooks/exhaustive-deps
  const droppedBoxes = new Set(result.dropped.map((d) => validIdx[d]));
  const left = Math.max(0, MIN_SHOTS - result.count);
  const history = historyFor(dialIns, club.id, swing);
  const last = history[history.length - 1];
  const fullDone = isDialed(dialIns, club.id) || !!saved;

  const setShot = (i: number, v: string) => {
    const clean = v.replace(/[^\d]/g, "").slice(0, 3);
    setShots((prev) => prev.map((s, j) => (j === i ? clean : s)));
  };

  const save = async () => {
    if (result.stock === null || saving) return;
    setSaving(true);
    try {
      const valid = parsed.filter((n): n is number => n !== null);
      const { record, yardages: y } = await saveDialIn(
        { clubId: club.id, clubName: club.name, swing, carry: result.stock, shots: valid, dropped: result.dropped },
        yardages,
      );
      saveDraft(club.id, swing, null);
      setPrevCarry(last?.carry ?? null);
      onSaved(record, y);
      setSaved(record);
      track("dial_in_club_saved", { swing, shots: valid.length, dropped: result.dropped.length });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      toast.error("Couldn't save that number. Check your connection and try again. Your shots are still here.");
    } finally {
      setSaving(false);
    }
  };

  if (saved) {
    const missingSwing = SWINGS.find((s) => s.key !== "full" && !yardages[club.id]?.[s.col] && s.key !== swing);
    return (
      <AppShell showBack onBack={onBack}>
        <div className="flex min-h-[calc(100dvh-7rem)] flex-col pb-8">
          <div className="flex flex-1 flex-col items-center justify-center text-center animate-in fade-in zoom-in-95 duration-300">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check className="h-7 w-7" strokeWidth={3} />
            </span>
            <p className="mt-5 text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">{club.name} · {info.long}</p>
            <p className="mt-2 font-stats text-[104px] leading-none tabular-nums text-foreground">
              {roundYds(saved.carry)}<span className="ml-1.5 text-[40px] text-muted-foreground">yds</span>
            </p>
            <p className="mt-2 text-[15px] text-muted-foreground">
              Saved to your bag.{prevCarry !== null ? ` Last time ${roundYds(prevCarry)}.` : ""}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">Your sessions and targets use it from now on.</p>
          </div>
          <div className="space-y-2">
            {nextClub && (
              <button
                type="button"
                onClick={() => onOpenClub(nextClub.id, "full")}
                className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground text-[15px] font-bold active:opacity-90"
              >
                Next: {nextClub.name}
              </button>
            )}
            {missingSwing && (
              <button
                type="button"
                onClick={() => onSwing(missingSwing.key)}
                className="h-12 w-full rounded-[14px] border border-border bg-card text-[14px] font-bold text-primary active:bg-muted"
              >
                Add the {missingSwing.long} for {club.name}
              </button>
            )}
            <button type="button" onClick={onBack} className="h-12 w-full text-[14px] font-bold text-muted-foreground active:text-foreground">
              {nextClub ? "Done for now" : "See all clubs"}
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell showBack onBack={onBack}>
      <div className="pb-8">
        <button type="button" onClick={onBack} className="-ml-1 mb-3 flex items-center gap-1 text-[14px] font-semibold text-primary">
          <ChevronLeft className="h-5 w-5" /> All clubs
        </button>
        <p className="text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground tabular-nums">Club {index + 1} of {total}</p>
        <h1 className="mt-1 font-display text-[40px] leading-[1] tracking-[-0.01em]">{club.name}</h1>

        {/* Swing */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Swing">
          {SWINGS.map((s) => {
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={swing === s.key}
                onClick={() => onSwing(s.key)}
                className={cn(
                  "h-9 rounded-full text-[14px] font-bold transition-colors disabled:opacity-40",
                  swing === s.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {s.label}{s.key === "full" ? " swing" : ""}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] text-muted-foreground">
          {swing === "full"
            ? fullDone ? "Redo your full swing any time. The new number replaces the old one." : "Your stock number. Switch to ¾ or ½ any time."
            : `Same club, a ${info.long}. The new number replaces the old one.`}
        </p>

        {/* Shots */}
        <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          Carry for each shot
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {shots.map((s, i) => {
            const dropped = droppedBoxes.has(i);
            return (
              <div key={i} className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1.5 text-[10.5px] font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                <input
                  ref={(el) => { inputs.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="next"
                  aria-label={`Shot ${i + 1} carry in yards`}
                  value={s}
                  placeholder="-"
                  onChange={(e) => setShot(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const nextEl = inputs.current[i + 1];
                      if (nextEl) nextEl.focus(); else (e.target as HTMLInputElement).blur();
                    }
                  }}
                  className={cn(
                    "h-16 w-full rounded-[14px] border bg-background text-center font-stats text-[30px] tabular-nums outline-none transition focus:border-primary placeholder:text-muted-foreground/30",
                    dropped ? "border-dashed border-border text-muted-foreground/45 line-through decoration-2" : "border-border",
                  )}
                />
                {dropped && (
                  <span className="pointer-events-none absolute bottom-1 left-0 right-0 text-center text-[9.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Dropped
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {shots.length < MAX_SHOTS && (
          <button
            type="button"
            onClick={() => {
              setShots((prev) => [...prev, ""]);
              window.setTimeout(() => inputs.current[shots.length]?.focus(), 50);
            }}
            className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-[14px] font-bold text-primary active:bg-muted"
          >
            <Plus className="h-4 w-4" /> Add a shot
          </button>
        )}

        {/* Stock number */}
        <div className="mt-5 rounded-[22px] border border-border bg-card p-5 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Stock carry</p>
          {result.stock !== null ? (
            <>
              <p className="mt-1 font-stats text-[72px] leading-none tabular-nums text-primary">
                {roundYds(result.stock)}<span className="ml-1 text-[28px] text-muted-foreground">yds</span>
              </p>
              <p className="mt-2 text-[13px] text-muted-foreground tabular-nums">
                Average of {result.count - result.dropped.length} shots
                {result.dropped.length > 0 ? `, ${result.dropped.length} mishit${result.dropped.length === 1 ? "" : "s"} dropped` : ""}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-stats text-[72px] leading-none tabular-nums text-muted-foreground/30">--</p>
              <p className="mt-2 text-[13px] text-muted-foreground">
                {result.count === 0 ? `Hit ${MIN_SHOTS} ${info.long}s and type each carry.` : `${left} more shot${left === 1 ? "" : "s"} to go.`}
              </p>
            </>
          )}
          {last && (
            <p className="mt-2 text-[12.5px] font-semibold text-muted-foreground tabular-nums">
              Last dialed in at {roundYds(last.carry)} on {fmtDate(last.createdAt)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={save}
          disabled={result.stock === null || saving}
          className="mt-4 h-14 w-full rounded-[14px] bg-primary text-primary-foreground text-[15px] font-bold active:opacity-90 disabled:opacity-40"
        >
          {saving ? "Saving..." : result.stock !== null ? `Save ${roundYds(result.stock)} yds to my bag` : `Save after ${MIN_SHOTS} shots`}
        </button>

        {/* Over time: Pro */}
        {history.length > 0 && (
          isPro ? (
            <div className="mt-7">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">{club.name} over time</p>
              <div className="mt-3 overflow-hidden rounded-[18px] border border-border bg-card">
                {[...history].reverse().map((h, i, arr) => {
                  const prev = arr[i + 1];
                  const delta = prev ? h.carry - prev.carry : null;
                  return (
                    <div key={h.id} className={cn("flex items-center justify-between px-4 py-3", i > 0 && "border-t border-border")}>
                      <span className="text-[14px] font-semibold">{fmtDate(h.createdAt)}</span>
                      <span className="flex items-baseline gap-2 tabular-nums">
                        {delta !== null && delta !== 0 && (
                          <span className={cn("text-[13px] font-bold", delta > 0 ? "text-primary" : "text-muted-foreground")}>
                            {delta > 0 ? `+${delta}` : delta}
                          </span>
                        )}
                        <span className="font-stats text-[24px] leading-none">{roundYds(h.carry)}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setProOpen(true)}
              className="mt-7 flex w-full items-center gap-3 rounded-[18px] border border-border bg-card px-4 py-3.5 text-left active:bg-muted"
            >
              <Lock className="h-4 w-4 shrink-0 text-gold" />
              <span className="flex-1">
                <span className="block text-[15px] font-bold">See {club.name} over time</span>
                <span className="block text-[12.5px] text-muted-foreground">Every dial in is kept. Pro shows how your numbers change.</span>
              </span>
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            </button>
          )
        )}

        {shots.some((s) => s) && (
          <button
            type="button"
            onClick={() => setShots(Array(MIN_SHOTS).fill(""))}
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 text-[13px] font-bold text-muted-foreground active:text-foreground"
          >
            <X className="h-3.5 w-3.5" /> Clear shots
          </button>
        )}
      </div>
      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
        reason="Every dial in is saved to your account. Go Pro to see how each club's number changes over time."
        feature="Yardage history"
      />
    </AppShell>
  );
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
