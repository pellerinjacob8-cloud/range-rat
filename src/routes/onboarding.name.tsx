import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { supabase } from "@/lib/supabase";
import { finishSignup, parseHandicap } from "@/lib/signup";

export const Route = createFileRoute("/onboarding/name")({
  component: OnboardingName,
});

// Backup for accounts that have no name yet (signup was cut off, or the
// account is from before the one screen signup). AuthGate sends them here.
function OnboardingName() {
  const navigate = useNavigate();
  useForceLightMode();
  const [firstName, setFirstName] = useState("");
  const [handicap, setHandicap] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hcp = parseHandicap(handicap);
  const canSave = !!firstName.trim() && hcp.valid && !saving;

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) navigate({ to: "/login" });
    });
  }, [navigate]);

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await finishSignup(firstName, hcp.value);
    } catch (err) {
      console.error("Onboarding save failed:", err);
      setError("Couldn't save. Check your connection and try again.");
      setSaving(false);
    }
  };

  const field = "h-[52px] w-full rounded-[14px] border bg-card px-4 text-[16px] outline-none transition-colors focus:border-primary";

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); void save(); }}
      className="min-h-screen bg-background flex flex-col px-6 pt-[env(safe-area-inset-top)]"
    >
      <h1 className="mt-16 type-title">What should we call you?</h1>
      <div className="mt-6 space-y-4">
        <div>
          <label htmlFor="ob-name" className="mb-2 block text-muted-foreground type-tag">First name</label>
          <input id="ob-name" type="text" autoComplete="given-name" maxLength={40} placeholder="First name"
            value={firstName} onChange={(e) => setFirstName(e.target.value)} className={`${field} border-border`} />
        </div>
        <div>
          <label htmlFor="ob-hcp" className="mb-2 flex items-baseline justify-between text-muted-foreground">
            <span className="type-tag">Handicap</span>
            <span className="text-[11px]">Optional</span>
          </label>
          <input id="ob-hcp" type="text" autoComplete="off" placeholder="14.2 or +2"
            value={handicap} onChange={(e) => setHandicap(e.target.value)}
            className={`${field} ${hcp.valid ? "border-border" : "border-destructive"}`} />
          {!hcp.valid && (
            <p className="mt-1.5 text-[13px] text-destructive font-medium">Enter a handicap from +10 to 54, or leave it empty.</p>
          )}
        </div>
        {error && <p role="alert" className="text-[13px] font-semibold text-destructive">{error}</p>}
      </div>
      <div className="flex-1" />
      <div className="pb-10 pt-6">
        <button type="submit" disabled={!canSave}
          className="h-14 w-full rounded-[14px] bg-primary text-white disabled:opacity-40 active:opacity-90 transition-opacity type-button">
          {saving ? "Saving…" : "Continue"}
        </button>
      </div>
    </form>
  );
}
