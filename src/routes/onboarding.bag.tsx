import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { track } from "@/lib/trackEvent";
import { useEffect, useState } from "react";
import { ChevronLeft, Check } from "lucide-react";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { fetchBag, saveBag } from "@/lib/db";
import type { Club } from "@/lib/db";
import { toast } from "sonner";

export const Route = createFileRoute("/onboarding/bag")({
  component: OnboardingBag,
});

const CLUBS: { id: string; name: string; type: string }[] = [
  { id: "driver", name: "Driver", type: "wood" },
  { id: "3w", name: "3 Wood", type: "wood" },
  { id: "5w", name: "5 Wood", type: "wood" },
  { id: "3h", name: "3 Hybrid", type: "hybrid" },
  { id: "4h", name: "4 Hybrid", type: "hybrid" },
  { id: "5h", name: "5 Hybrid", type: "hybrid" },
  { id: "2i", name: "2 Iron", type: "iron" },
  { id: "3i", name: "3 Iron", type: "iron" },
  { id: "4i", name: "4 Iron", type: "iron" },
  { id: "5i", name: "5 Iron", type: "iron" },
  { id: "6i", name: "6 Iron", type: "iron" },
  { id: "7i", name: "7 Iron", type: "iron" },
  { id: "8i", name: "8 Iron", type: "iron" },
  { id: "9i", name: "9 Iron", type: "iron" },
  { id: "pw", name: "Pitching Wedge", type: "wedge" },
  { id: "gw", name: "Gap Wedge", type: "wedge" },
  { id: "sw", name: "Sand Wedge", type: "wedge" },
  { id: "lw", name: "Lob Wedge", type: "wedge" },
];

const IRON_IDS = ["2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i"] as const;

function fillIronRange(prev: Set<string>, tappedId: string): Set<string> {
  const next = new Set(prev);
  const tappedIdx = IRON_IDS.indexOf(tappedId as typeof IRON_IDS[number]);
  if (tappedIdx === -1) return next;

  // Tapping a selected iron removes just that one, at any position, so you can
  // drop a 3i out of a 4-9 set or build a custom gapped set (e.g. 2i + 4-9).
  if (next.has(tappedId)) {
    next.delete(tappedId);
    return next;
  }

  // Tapping an unselected iron fills the range to the existing selection.
  const selectedIronIdxs = IRON_IDS
    .map((id, i) => (next.has(id) ? i : -1))
    .filter(i => i !== -1);

  if (selectedIronIdxs.length === 0) {
    next.add(tappedId);
    return next;
  }

  const newLo = Math.min(...selectedIronIdxs, tappedIdx);
  const newHi = Math.max(...selectedIronIdxs, tappedIdx);
  for (let i = newLo; i <= newHi; i++) next.add(IRON_IDS[i]);
  return next;
}

// The quick bag picker, opened from the Get started list (a signup step before
// 2026-12-23). A golfer who already has clubs goes to the bag editor instead,
// because saving here replaces the whole bag.

// Two or more irons are saved as an iron set (header row + child irons), the
// same shape the profile editor builds, so the user can add the brand and
// model once for the whole set. Children keep canonical ids ("7i") so drills
// still recognize them.
const ONBOARDING_SET_ID = "irons";

function buildBag(selected: Set<string>): Club[] {
  const picked = CLUBS.filter(c => selected.has(c.id));
  const irons = picked.filter(c => c.type === "iron");
  const asSet = irons.length >= 2;
  const toClub = (c: typeof CLUBS[number]): Club => ({
    id: c.id,
    name: c.name,
    // The profile editor has a dedicated Driver type; keep them consistent.
    type: c.id === "driver" ? "driver" : c.type,
  });

  const clubs: Club[] = [];
  for (const c of picked) {
    if (c.type === "iron" && asSet) {
      if (c.id === irons[0].id) clubs.push({ id: ONBOARDING_SET_ID, name: "Iron Set", type: "iron-set" });
      clubs.push({ ...toClub(c), parentSetId: ONBOARDING_SET_ID, ironNumber: parseInt(c.id, 10) });
    } else {
      clubs.push(toClub(c));
    }
  }
  return clubs;
}

function OnboardingBag() {
  const navigate = useNavigate();
  useForceLightMode();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchBag()
      .then((bag) => { if (bag.length > 0) navigate({ to: "/profile", search: { view: "bag" }, replace: true }); })
      .catch(() => {});
  }, [navigate]);

  const toggle = (id: string, type: string) => {
    setSelected(prev => {
      if (type === "iron") return fillIronRange(prev, id);
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const finish = async () => {
    setSaving(true);
    try {
      await saveBag(buildBag(selected));
      track("bag_saved", { club_count: selected.size });
      navigate({ to: "/" });
    } catch {
      toast("Something went wrong. Please try again.");
      setSaving(false);
    }
  };

  const groups = [
    { label: "Woods", ids: ["driver", "3w", "5w"] },
    { label: "Hybrids", ids: ["3h", "4h", "5h"] },
    { label: "Irons", ids: ["2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i"] },
    { label: "Wedges", ids: ["pw", "gw", "sw", "lw"] },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col px-6">
      <div className="h-11" />

      <div className="flex items-center justify-between pt-6">
        <button onClick={() => navigate({ to: "/" })} aria-label="Back" className="text-muted-foreground -ml-1 p-1">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <p className="text-muted-foreground type-label">Get started</p>
        <button
          onClick={() => navigate({ to: "/" })}
          className="text-[13px] text-muted-foreground font-medium p-2 -m-2"
        >
          Not now
        </button>
      </div>

      <div className="mt-7">
        <h1 className="type-title">
          What's in<br />your bag?
        </h1>
        <p className="mt-3 text-[13px] text-muted-foreground">Select the clubs you carry. Add brands and models anytime in Profile, then Bag & training aids.</p>
      </div>

      <div className="mt-6 space-y-5 overflow-y-auto pb-4">
        {groups.map(group => (
          <div key={group.label}>
            <div className="flex items-baseline justify-between mb-2">
              <p className="text-muted-foreground type-tag">{group.label}</p>
              {group.label === "Irons" && (
                <p className="text-[10px] text-muted-foreground">Tap two to fill · tap one to remove</p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {group.ids.map(id => {
                const club = CLUBS.find(c => c.id === id)!;
                const on = selected.has(id);
                return (
                  <button
                    key={id}
                    onClick={() => toggle(id, club.type)}
                    aria-pressed={on}
                    className={`h-12 rounded-[12px] flex items-center justify-between px-4 border text-[15px] font-semibold transition-colors ${
                      on
                        ? "bg-primary text-white border-primary"
                        : "bg-card border-border text-foreground active:bg-muted"
                    }`}
                  >
                    <span>{club.name}</span>
                    {on && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex-1" />

      <div className="pb-10 pt-4">
        <button
          onClick={finish}
          disabled={saving || selected.size === 0}
          className="h-14 w-full rounded-[14px] bg-primary text-white disabled:opacity-40 active:opacity-90 transition-opacity type-button"
        >
          {saving ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Saving…
            </span>
          ) : (
            // Selected-club count confirms the taps registered before committing
            selected.size > 0 ? `Save · ${selected.size} club${selected.size === 1 ? "" : "s"}` : "Save"
          )}
        </button>
      </div>
    </div>
  );
}
