import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { supabase } from "@/lib/supabase";
import { finishSignup, parseHandicap, setSignupBusy } from "@/lib/signup";
import { googleFirstName } from "@/lib/googleSignIn";

export const Route = createFileRoute("/onboarding/name")({
  component: OnboardingName,
});

// The last signup step, for Google and email alike. AuthGate also sends any
// account with no name here, for example when signup was cut off.
function OnboardingName() {
  const navigate = useNavigate();
  useForceLightMode();
  const [firstName, setFirstName] = useState("");
  const [handicap, setHandicap] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hcp = parseHandicap(handicap);
  const canSave = !!firstName.trim() && hcp.valid && !saving;

  // Skip keeps the name Google gave us, if there is one
  const googleName = useRef("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) { navigate({ to: "/login" }); return; }
      googleName.current = googleFirstName(session.user);
      setFirstName((typed) => typed || googleName.current);
    });
  }, [navigate]);

  // Swiping back after leaving can bring this screen back mid save: start fresh
  useEffect(() => {
    const reload = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener("pageshow", reload);
    return () => window.removeEventListener("pageshow", reload);
  }, []);

  const save = async (name: string, handicapValue: number | undefined) => {
    setSaving(true);
    setError(null);
    // Keeps AuthGate from leaving this screen mid save
    setSignupBusy(true);
    try {
      await finishSignup(name, handicapValue);
    } catch (err) {
      setSignupBusy(false);
      console.error("Onboarding save failed:", err);
      setError("Couldn't save. Check your connection and try again.");
      setSaving(false);
    }
  };

  const field = "h-[52px] w-full rounded-[14px] border bg-card px-4 text-[16px] outline-none transition-colors focus:border-primary";

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); if (canSave) void save(firstName, hcp.value); }}
      className="min-h-screen bg-background flex flex-col px-6 pt-[env(safe-area-inset-top)]"
    >
      <h1 className="mt-16 type-title">One more thing</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">Your handicap helps us match sessions to your game.</p>
      <div className="mt-8 space-y-6">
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
        <button type="button" disabled={saving} onClick={() => void save(googleName.current, undefined)}
          className="mt-2 w-full py-3 text-center text-[13px] font-semibold text-muted-foreground disabled:opacity-40">
          Skip
        </button>
      </div>
    </form>
  );
}
