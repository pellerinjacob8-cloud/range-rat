import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Minus, Plus, Search, Target, Trash2, X } from "lucide-react";
import { FREE_CUSTOM_LIMIT, isAtCustomFreeLimit, loadFavoritesAsync, saveCustomSessionAsync } from "@/lib/favorites";
import { useAuth } from "@/context/AuthContext";
import { ProModal } from "@/components/ProModal";
import { CANONICAL_CLUBS, DRILLS_BY_GOAL, GOALS, type ClubGroup, type SessionDrill } from "@/lib/drills";
import { fetchPlayableBag, type Club } from "@/lib/db";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { addTrainingAid, cleanAidName, fetchTrainingAids, loadCachedAids, MAX_AID_LENGTH } from "@/lib/trainingAids";
import { FREE_TEST_LIMIT, atFreeTestLimit, newTestId, saveCustomTest, syncCustomTests } from "@/lib/customTests";
import { track } from "@/lib/trackEvent";

export const Route = createFileRoute("/custom-session")({
  // ?mode=test builds a test for the Test tab: every block is scored.
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode === "test" ? ("test" as const) : undefined,
  }),
  component: CustomSessionBuilderPage,
});

// ─── Clubs ────────────────────────────────────────────────────────────────────

const ANY_CLUB = "Any club";
const DEFAULT_CLUBS = ["Driver", "3 Wood", "5 Iron", "7 Iron", "9 Iron", "Pitching Wedge", "Sand Wedge"];
const BALL_CHIPS = [1, 3, 5, 10, 15];

interface ClubOption {
  name: string;  // stored on the block and shown in the runner
  short: string; // chip label
  group?: ClubGroup;
  order: number;
}

function canonicalFor(id: string | undefined, name: string) {
  return CANONICAL_CLUBS.find((c) => c.id === id) ?? CANONICAL_CLUBS.find((c) => c.name === name);
}

function shortName(name: string, id?: string): string {
  const canon = canonicalFor(id, name);
  if (!canon) return name;
  if (canon.id === "driver") return "Driver";
  return canon.id.toUpperCase().replace(/I$/, "i");
}

function clubOptions(bag: Club[]): ClubOption[] {
  const source = bag.length > 0
    ? bag.map((c) => ({ id: c.id, name: c.name, sort: c.sortOrder }))
    : DEFAULT_CLUBS.map((name) => ({ id: undefined, name, sort: undefined }));
  const seen = new Set<string>();
  return source
    .filter((c) => c.name && !seen.has(c.name) && seen.add(c.name))
    .map((c) => {
      const canon = canonicalFor(c.id, c.name);
      return { name: c.name, short: shortName(c.name, c.id), group: canon?.group, order: canon?.sortOrder ?? c.sort ?? 50 };
    })
    // Longest club first, the way a bag reads from the top
    .sort((a, b) => b.order - a.order);
}

// Small label over each block, from its club. Order is never changed.
function sectionFor(group: ClubGroup | undefined): string {
  if (group === "wedges") return "Wedges";
  if (group === "short-irons" || group === "long-irons") return "Irons";
  if (group === "woods") return "Woods";
  if (group === "driver") return "Tee shots";
  return "Practice";
}

// ─── Drill library ────────────────────────────────────────────────────────────

interface LibraryDrill {
  name: string;
  tip: string;
  category: string;
  clubTips?: Partial<Record<ClubGroup, string>>;
}

const WARM_UP_DRILLS: LibraryDrill[] = [
  { name: "Easy Half Swings", tip: "Half swings, focus on tempo and clean contact.", category: "Warm up" },
  { name: "Short Chips", tip: "Pick a target 15 ft out.", category: "Warm up" },
  { name: "Stock Shot", tip: "Full but smooth swings. Lock in your stock shot.", category: "Warm up" },
];

const LIBRARY: LibraryDrill[] = [
  ...WARM_UP_DRILLS,
  ...GOALS.flatMap(({ value, label }) =>
    DRILLS_BY_GOAL[value].map((d) => ({ name: d.name, tip: d.description, category: label, clubTips: d.clubDescriptions })),
  ),
];

const LIBRARY_CATEGORIES = ["All", ...Array.from(new Set(LIBRARY.map((d) => d.category)))];

// ─── Builder block ────────────────────────────────────────────────────────────

interface BlockValue {
  club: string;
  group?: ClubGroup;
  balls: number;
  focus: string;
  tip: string;
  aid: string;
  // Score this block: Hit / Miss buttons in the runner, pass with `need` hits.
  scored: boolean;
  need: number;
  target: string;
}

interface BuilderBlock extends BlockValue {
  key: string;
}

function newKey() {
  return `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function clampBalls(n: number) {
  return Math.max(1, Math.min(200, Math.round(n) || 1));
}

// Default pass mark when scoring is turned on: 70% of the balls, rounded up.
function defaultNeed(balls: number) {
  return Math.max(1, Math.ceil(balls * 0.7));
}

// The pass mark never goes over the block's ball count.
function needFor(b: BlockValue) {
  return Math.min(Math.max(1, b.need), b.balls);
}

function scoreLine(b: BlockValue) {
  return `Pass ${needFor(b)} of ${b.balls}${b.target.trim() ? `, ${b.target.trim()}` : ""}`;
}

function estimateMinutes(balls: number) {
  return Math.max(5, Math.round((balls * 50) / 60 / 5) * 5);
}

function toDrills(blocks: BuilderBlock[]): SessionDrill[] {
  return blocks.map((b) => ({
    id: b.key,
    club: b.club,
    drillName: b.focus.trim() || "Hit to a target",
    description: b.tip.trim(),
    balls: b.balls,
    unit: "balls",
    section: sectionFor(b.group),
    ...(b.aid ? { aid: b.aid } : {}),
    ...(b.scored ? { score: { need: needFor(b), ...(b.target.trim() ? { target: b.target.trim() } : {}) } } : {}),
  }));
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CustomSessionBuilderPage() {
  const navigate = useNavigate();
  const isTest = Route.useSearch().mode === "test";
  const backTo = isTest ? "/tests" : "/practice";
  const [name, setName] = useState("");
  const [blocks, setBlocks] = useState<BuilderBlock[]>([]);
  const [bag, setBag] = useState<Club[]>([]);
  const clubs = useMemo(() => clubOptions(bag), [bag]);
  const [aids, setAids] = useState<string[]>(loadCachedAids);
  // The block being set up in the panel. Club and balls stay for the next
  // block; focus, tip, aid and scoring clear after each Add.
  const [draft, setDraft] = useState<BlockValue>({ club: ANY_CLUB, balls: 5, focus: "", tip: "", aid: "", scored: isTest, need: defaultNeed(5), target: "" });
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { isPro } = useAuth();
  const [proOpen, setProOpen] = useState(false);

  useEffect(() => {
    fetchPlayableBag().then(setBag).catch(() => {});
    fetchTrainingAids().then(setAids).catch(() => {});
  }, []);

  const totalBalls = blocks.reduce((s, b) => s + b.balls, 0);
  const canPreview = name.trim().length > 0 && blocks.length > 0;

  const addAid = async (aidName: string) => {
    const clean = cleanAidName(aidName);
    if (!clean) return null;
    const existing = aids.find((a) => a.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    setAids((prev) => [...prev, clean]);
    try {
      setAids(await addTrainingAid(aids, clean));
    } catch {
      toast.error("Couldn't save that aid to My aids, but it's on this block.");
    }
    return clean;
  };

  const addBlock = () => {
    setBlocks((prev) => [...prev, { ...draft, key: newKey() }]);
    setDraft((d) => ({ ...d, focus: "", tip: "", aid: "", scored: isTest, target: "", need: defaultNeed(d.balls) }));
    setEditingKey(null);
  };

  const update = (key: string, patch: Partial<BlockValue>) =>
    setBlocks((prev) => prev.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  const remove = (key: string) => {
    setBlocks((prev) => prev.filter((b) => b.key !== key));
    setEditingKey(null);
  };

  const move = (index: number, dir: -1 | 1) =>
    setBlocks((prev) => {
      const to = index + dir;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });

  // Save lands on My Sessions with the new session there; Save & Run starts it.
  const save = async (andRun: boolean) => {
    if (!canPreview || saving) return;
    setSaving(true);
    if (isTest) {
      await saveTest(andRun);
      return;
    }
    try {
      // Free accounts keep FREE_CUSTOM_LIMIT custom sessions. Checked at save
      // so the blocks stay on screen if they hit the limit.
      if (!isPro && isAtCustomFreeLimit(await loadFavoritesAsync())) {
        setSaving(false);
        setProOpen(true);
        return;
      }
      const fav = await saveCustomSessionAsync(name.trim(), toDrills(blocks));
      if (andRun) {
        navigate({ to: "/practice", search: { run: fav.id } });
      } else {
        toast.success("Session saved to My Sessions.");
        navigate({ to: "/practice", search: { open: "mine" } });
      }
    } catch {
      toast.error("Couldn't save the session. Your blocks are still here, so try again.");
      setSaving(false);
    }
  };

  // Tests go to the Test tab (custom_tests), never My Sessions. Every block
  // is scored. Free accounts build FREE_TEST_LIMIT; Pro is unlimited.
  const saveTest = async (andRun: boolean) => {
    try {
      if (!isPro && atFreeTestLimit(await syncCustomTests())) {
        setSaving(false);
        setProOpen(true);
        return;
      }
      const id = newTestId();
      const drills = toDrills(blocks.map((b) => ({ ...b, scored: true })));
      await saveCustomTest({ id, name: name.trim(), blocks: drills, createdAt: Date.now() });
      track("custom_test_built", { blocks: drills.length, balls: totalBalls });
      if (andRun) {
        navigate({ to: "/tests", search: { run: id } });
      } else {
        toast.success("Test saved to Your tests.");
        navigate({ to: "/tests" });
      }
    } catch {
      toast.error("Couldn't save the test. Your blocks are still here, so try again.");
      setSaving(false);
    }
  };

  const draftClubLabel = draft.club === ANY_CLUB ? "any club" : draft.club;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Nav bar */}
      <div className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 border-b border-border">
        <button
          type="button"
          onClick={() => navigate({ to: backTo })}
          className="flex items-center gap-1 text-muted-foreground -ml-1 p-1"
        >
          <ChevronLeft className="h-5 w-5" />
          <span className="text-[14px] font-semibold">{isTest ? "Test" : "Practice"}</span>
        </button>
        <p className="text-[14px] font-bold uppercase tracking-[0.12em]">{isTest ? "New Test" : "New Session"}</p>
        <div className="w-16" />
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-40">
        {/* Session name */}
        <div className="mt-6">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground mb-2">{isTest ? "Test Name" : "Session Name"}</p>
          <input
            id="session-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isTest ? "e.g. Wedge Test" : "e.g. Wedge Ladder"}
            maxLength={80}
            className="w-full bg-transparent border-0 border-b-2 border-primary outline-none font-display text-[32px] leading-none tracking-[-0.01em] pb-1.5 placeholder:text-muted-foreground/30"
          />
        </div>

        {isTest && (
          <p className="mt-4 text-[13.5px] text-muted-foreground">
            Every block is scored. Set how many hits pass each one. Pass the test by passing every block.
          </p>
        )}

        {/* Live total */}
        <div className="mt-5 flex items-baseline gap-4 tabular-nums">
          <p className="text-[13px] text-muted-foreground"><span className="font-stats text-[22px] text-primary">{blocks.length}</span> blocks</p>
          <p className="text-[13px] text-muted-foreground"><span className="font-stats text-[22px] text-primary">{totalBalls}</span> balls</p>
          {totalBalls > 0 && (
            <p className="text-[13px] text-muted-foreground">about <span className="font-stats text-[22px] text-primary">{estimateMinutes(totalBalls)}</span> min</p>
          )}
        </div>

        {/* Added blocks: compact rows, tap to edit */}
        {blocks.length > 0 && (
          <div className="mt-4 rounded-[16px] border border-border bg-card divide-y divide-border">
            {blocks.map((b, i) =>
              editingKey === b.key ? (
                <div key={b.key} className="px-4 py-4">
                  <div className="flex items-center gap-1">
                    <p className="flex-1 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                      Editing block {i + 1}
                    </p>
                    <button type="button" aria-label="Move block up" disabled={i === 0} onClick={() => move(i, -1)} className="p-1.5 text-muted-foreground disabled:opacity-25">
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Move block down" disabled={i === blocks.length - 1} onClick={() => move(i, 1)} className="p-1.5 text-muted-foreground disabled:opacity-25">
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Remove block" onClick={() => remove(b.key)} className="p-1.5 text-muted-foreground active:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <BlockFields value={b} clubs={clubs} aids={aids} onAddAid={addAid} onChange={(patch) => update(b.key, patch)} forceScored={isTest} />
                  <button
                    type="button"
                    onClick={() => setEditingKey(null)}
                    className="mt-4 h-11 w-full rounded-[12px] border border-border bg-background text-[14px] font-bold active:bg-muted"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setEditingKey(b.key)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted"
                >
                  <span className="w-5 shrink-0 font-stats text-[17px] tabular-nums text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="truncate text-[15px] font-bold">{b.club}</p>
                      <p className="shrink-0 text-[13px] font-semibold text-muted-foreground tabular-nums">{b.balls} {b.balls === 1 ? "ball" : "balls"}</p>
                    </div>
                    <p className="truncate text-[13px] text-muted-foreground">
                      {b.focus.trim() || "Hit to a target"}{b.aid ? ` · ${b.aid}` : ""}
                    </p>
                    {b.scored && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-bold text-gold">
                        <Target className="h-3 w-3" /> Scored · {scoreLine(b)}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ),
            )}
          </div>
        )}

        {/* New block panel: set it all up, then add */}
        <div className="mt-4 rounded-[16px] border-2 border-primary/40 bg-card px-4 py-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            {blocks.length === 0 ? "First block" : `Block ${blocks.length + 1}`}
          </p>
          <BlockFields key={blocks.length} value={draft} clubs={clubs} aids={aids} onAddAid={addAid} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} chips forceScored={isTest} />
          <button
            type="button"
            onClick={addBlock}
            className="mt-4 h-12 w-full rounded-[12px] bg-primary text-primary-foreground text-[14px] font-bold active:opacity-90 flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Add {draft.balls} ball{draft.balls !== 1 ? "s" : ""} with {draftClubLabel}
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="fixed bottom-0 left-0 right-0 bg-background border-t border-border px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          disabled={!canPreview}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground font-bold text-[14px] uppercase tracking-[0.06em] disabled:opacity-40 active:opacity-90 transition-opacity"
        >
          {isTest ? "Preview Test" : "Preview Session"}
        </button>
        {!canPreview && (
          <p className="mt-2 text-center text-[12px] text-muted-foreground">
            {name.trim() ? "Add at least one block to preview." : "Name your session and add a block to preview."}
          </p>
        )}
      </div>

      {previewOpen && (
        <PreviewSheet
          isTest={isTest}
          name={name.trim()}
          blocks={blocks}
          totalBalls={totalBalls}
          saving={saving}
          onBack={() => setPreviewOpen(false)}
          onSave={save}
        />
      )}

      <ProModal
        open={proOpen}
        onClose={() => setProOpen(false)}
        reason={isTest
          ? `Free accounts can build ${FREE_TEST_LIMIT} test. Go Pro to build as many as you want, or remove your test on the Test tab.`
          : `Free accounts can keep ${FREE_CUSTOM_LIMIT} custom session. Go Pro to save as many as you want, or remove your saved one in My Sessions.`}
        feature={isTest ? "Custom tests" : "Custom sessions"}
      />
    </div>
  );
}

// ─── Stepper ──────────────────────────────────────────────────────────────────

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        onClick={() => onChange(clampBalls(value - 1))}
        className="h-9 w-9 rounded-l-[10px] border border-border bg-muted flex items-center justify-center active:bg-muted/60"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(clampBalls(parseInt(e.target.value, 10)))}
        className="h-9 w-12 border-y border-border bg-background text-center text-[15px] font-bold outline-none tabular-nums"
      />
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        onClick={() => onChange(clampBalls(value + 1))}
        className="h-9 w-9 rounded-r-[10px] border border-border bg-muted flex items-center justify-center active:bg-muted/60"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

// ─── Block fields (new block panel and editing a block) ───────────────────────

function Chip({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      className={cn(
        "h-9 min-w-[44px] rounded-full border px-3 text-[13px] font-bold tabular-nums transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground active:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

function BlockFields({
  value,
  clubs,
  aids,
  onChange,
  onAddAid,
  chips = false,
  forceScored = false,
}: {
  value: BlockValue;
  clubs: ClubOption[];
  aids: string[];
  onChange: (patch: Partial<BlockValue>) => void;
  onAddAid: (name: string) => Promise<string | null>;
  chips?: boolean; // big club and ball chips in the new block panel
  forceScored?: boolean; // tests: scoring is always on, so the switch is hidden
}) {
  const [tipOpen, setTipOpen] = useState(value.tip.length > 0);
  const [panel, setPanel] = useState<"none" | "drills" | "aids">("none");
  const [newAid, setNewAid] = useState("");

  const setClub = (club: string) => onChange({ club, group: clubs.find((c) => c.name === club)?.group });

  const pickDrill = (d: LibraryDrill) => {
    const tip = (value.group && d.clubTips?.[value.group]) || d.tip;
    onChange({ focus: d.name, tip });
    setTipOpen(true);
    setPanel("none");
  };

  const saveNewAid = async () => {
    const added = await onAddAid(newAid);
    if (added) onChange({ aid: added });
    setNewAid("");
    setPanel("none");
  };

  return (
    <div>
      {/* Club */}
      {chips ? (
        <>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Club</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {clubs.map((c) => (
              <Chip key={c.name} active={value.club === c.name} onClick={() => setClub(c.name)} label={c.name}>{c.short}</Chip>
            ))}
            <Chip active={value.club === ANY_CLUB} onClick={() => setClub(ANY_CLUB)} label={ANY_CLUB}>Any</Chip>
          </div>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Balls</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {BALL_CHIPS.map((n) => (
              <Chip key={n} active={value.balls === n} onClick={() => onChange({ balls: n })}>{n}</Chip>
            ))}
            <Stepper value={value.balls} onChange={(n) => onChange({ balls: n })} label="Balls" />
          </div>
        </>
      ) : (
        <div className="mt-2 flex items-center gap-3">
          <select
            aria-label="Club"
            value={value.club}
            onChange={(e) => setClub(e.target.value)}
            className="min-w-0 flex-1 h-9 rounded-[10px] border border-border bg-background px-2.5 text-[15px] font-bold outline-none"
          >
            {!clubs.some((c) => c.name === value.club) && value.club !== ANY_CLUB && <option value={value.club}>{value.club}</option>}
            {clubs.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            <option value={ANY_CLUB}>{ANY_CLUB}</option>
          </select>
          <Stepper value={value.balls} onChange={(n) => onChange({ balls: n })} label="Balls" />
        </div>
      )}

      {/* Focus */}
      <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Focus</p>
      <input
        type="text"
        aria-label="Focus"
        value={value.focus}
        onChange={(e) => onChange({ focus: e.target.value })}
        placeholder="e.g. Start it at the flag"
        maxLength={200}
        className="mt-1.5 h-10 w-full rounded-[10px] border border-border bg-background px-3 text-[15px] font-semibold outline-none focus:border-primary placeholder:font-normal placeholder:text-muted-foreground/50"
      />

      {/* Tip */}
      {tipOpen && (
        <textarea
          aria-label="Tip"
          value={value.tip}
          onChange={(e) => onChange({ tip: e.target.value })}
          placeholder="Tip: how to do it, or what to feel"
          rows={4}
          maxLength={600}
          className="mt-2 w-full resize-y rounded-[10px] border border-border bg-background px-3 py-2 text-[14px] leading-snug outline-none focus:border-primary placeholder:text-muted-foreground/50"
        />
      )}

      {/* Aid on this block */}
      {value.aid && (
        <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-primary/40 bg-background pl-3 pr-1 py-1 text-[13px] font-semibold text-primary">
          Aid: {value.aid}
          <button type="button" aria-label="Remove aid from this block" onClick={() => onChange({ aid: "" })} className="rounded-full p-1">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Score this block */}
      <div className="mt-3 rounded-[12px] border border-border bg-background px-3 py-2.5">
        {forceScored ? (
          <p className="text-[14px] font-bold">Scoring</p>
        ) : (
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-[14px] font-bold">Score this block</span>
              <span className="block text-[12px] text-muted-foreground">Tap Hit or Miss on each ball, then pass or miss.</span>
            </span>
            <Switch
              checked={value.scored}
              onCheckedChange={(on) => onChange(on ? { scored: true, need: defaultNeed(value.balls) } : { scored: false })}
              aria-label="Score this block"
            />
          </label>
        )}
        {(value.scored || forceScored) && (
          <>
            <div className={cn("flex items-center gap-2", forceScored ? "mt-2" : "mt-3")}>
              <span className="text-[13px] font-semibold">Pass with</span>
              <Stepper
                value={Math.min(value.need, value.balls)}
                onChange={(n) => onChange({ need: Math.min(n, value.balls) })}
                label="Hits to pass"
              />
              <span className="text-[13px] font-semibold tabular-nums">of {value.balls}</span>
            </div>
            <input
              type="text"
              aria-label="Target"
              value={value.target}
              onChange={(e) => onChange({ target: e.target.value })}
              placeholder="Target (optional), e.g. inside 15 feet"
              maxLength={60}
              className="mt-2.5 h-10 w-full rounded-[10px] border border-border bg-card px-3 text-[14px] outline-none focus:border-primary placeholder:text-muted-foreground/50"
            />
          </>
        )}
      </div>

      {/* Extras */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4">
        {!tipOpen && (
          <button type="button" onClick={() => setTipOpen(true)} className="text-[13px] font-semibold text-primary py-1.5">
            + Add a tip
          </button>
        )}
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "drills" ? "none" : "drills"))}
          aria-expanded={panel === "drills"}
          className="text-[13px] font-semibold text-primary py-1.5 inline-flex items-center gap-1"
        >
          {panel === "drills" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Browse drills
        </button>
        <button
          type="button"
          onClick={() => setPanel((p) => (p === "aids" ? "none" : "aids"))}
          aria-expanded={panel === "aids"}
          className="text-[13px] font-semibold text-primary py-1.5 inline-flex items-center gap-1"
        >
          {panel === "aids" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Training aid
        </button>
      </div>

      {panel === "drills" && <DrillBrowser onPick={pickDrill} onClose={() => setPanel("none")} />}

      {panel === "aids" && (
        <div className="mt-2 rounded-[12px] border border-border bg-background p-3">
          {aids.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {aids.map((a) => (
                <Chip key={a} active={value.aid === a} onClick={() => { onChange({ aid: value.aid === a ? "" : a }); setPanel("none"); }}>{a}</Chip>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-muted-foreground">No aids yet. Add one you own and it's saved to My aids in your bag.</p>
          )}
          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              aria-label="New training aid"
              value={newAid}
              onChange={(e) => setNewAid(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") saveNewAid(); }}
              placeholder="New aid, e.g. Alignment sticks"
              maxLength={MAX_AID_LENGTH}
              className="h-9 min-w-0 flex-1 rounded-[10px] border border-border bg-card px-3 text-[14px] outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={saveNewAid}
              disabled={!newAid.trim()}
              className="h-9 shrink-0 rounded-[10px] bg-primary px-3 text-[13px] font-bold text-primary-foreground disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Drill browser (inside a block) ───────────────────────────────────────────

function DrillBrowser({ onPick, onClose }: { onPick: (d: LibraryDrill) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LIBRARY.filter((d) =>
      (category === "All" || d.category === category) &&
      (!q || d.name.toLowerCase().includes(q) || d.tip.toLowerCase().includes(q)),
    );
  }, [query, category]);

  return (
    <div className="mt-2 rounded-[12px] border border-border bg-background p-3">
      <div className="flex items-center gap-2 rounded-[10px] border border-border px-2.5">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          aria-label="Search drills"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search drills"
          className="h-9 min-w-0 flex-1 bg-transparent text-[14px] outline-none"
        />
        <button type="button" aria-label="Close drills" onClick={onClose} className="p-1 text-muted-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {LIBRARY_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3 text-[12px] font-bold",
              category === c ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground",
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="mt-2 max-h-72 overflow-y-auto space-y-1.5">
        {results.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">No drills match "{query}".</p>}
        {results.map((d) => (
          <button
            key={`${d.category}-${d.name}`}
            type="button"
            onClick={() => onPick(d)}
            className="w-full rounded-[10px] border border-border bg-card px-3 py-2.5 text-left active:bg-muted"
          >
            <p className="text-[14px] font-semibold leading-tight">{d.name}</p>
            <p className="mt-0.5 text-[12px] text-muted-foreground leading-snug line-clamp-2">{d.tip}</p>
            <p className="mt-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-primary">{d.category}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Preview ──────────────────────────────────────────────────────────────────

function PreviewSheet({
  isTest,
  name,
  blocks,
  totalBalls,
  saving,
  onBack,
  onSave,
}: {
  isTest: boolean;
  name: string;
  blocks: BuilderBlock[];
  totalBalls: number;
  saving: boolean;
  onBack: () => void;
  onSave: (andRun: boolean) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-background flex flex-col">
      <div className="flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 border-b border-border">
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-muted-foreground -ml-1 p-1">
          <ChevronLeft className="h-5 w-5" />
          <span className="text-[14px] font-semibold">Edit</span>
        </button>
        <p className="text-[14px] font-bold uppercase tracking-[0.12em]">Preview</p>
        <div className="w-16" />
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-36">
        <h1 className="mt-6 font-display text-[34px] leading-[1.05]">{name}</h1>
        <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">
          {blocks.length} block{blocks.length !== 1 ? "s" : ""} · {totalBalls} balls · about {estimateMinutes(totalBalls)} min
        </p>

        <ol className="mt-5 rounded-2xl border border-border bg-card divide-y divide-border">
          {blocks.map((b, i) => (
            <li key={b.key} className="flex gap-3 px-4 py-3.5">
              <span className="w-5 shrink-0 pt-0.5 font-stats text-[16px] tabular-nums text-muted-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{sectionFor(b.group)}</p>
                <div className="mt-0.5 flex items-baseline justify-between gap-3">
                  <p className="text-[15px] font-bold truncate">{b.club}</p>
                  <p className="shrink-0 text-[13px] font-semibold text-muted-foreground tabular-nums">
                    {b.balls} {b.balls === 1 ? "ball" : "balls"}
                  </p>
                </div>
                <p className="mt-0.5 text-[14px]">{b.focus.trim() || "Hit to a target"}</p>
                {b.aid && <p className="mt-0.5 text-[12.5px] font-semibold text-primary">Aid: {b.aid}</p>}
                {(b.scored || isTest) && (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-bold text-gold">
                    <Target className="h-3.5 w-3.5" /> {isTest ? scoreLine(b) : `Scored · ${scoreLine(b)}`}
                  </p>
                )}
                {b.tip.trim() && <p className="mt-1 text-[13px] text-muted-foreground leading-snug">{b.tip.trim()}</p>}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          {isTest
            ? "Tap Hit or Miss on every ball. Pass every block to pass the test."
            : "This is the order the runner will walk you through, one block at a time."}
        </p>
      </div>

      <div className="fixed bottom-0 left-0 right-0 bg-background border-t border-border px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => onSave(true)}
          disabled={saving}
          className="h-14 w-full rounded-[14px] bg-primary text-primary-foreground font-bold text-[14px] uppercase tracking-[0.06em] disabled:opacity-60 active:opacity-90"
        >
          {saving ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Saving
            </span>
          ) : "Save & Run"}
        </button>
        <button
          type="button"
          onClick={() => onSave(false)}
          disabled={saving}
          className="mt-2 h-12 w-full rounded-[14px] border border-border bg-card text-[14px] font-bold uppercase tracking-[0.06em] text-foreground disabled:opacity-60 active:bg-muted"
        >
          Save
        </button>
      </div>
    </div>
  );
}
