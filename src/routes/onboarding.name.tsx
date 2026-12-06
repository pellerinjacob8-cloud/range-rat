import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { supabase } from "@/lib/supabase";
import { saveProfile, saveHandicapSnapshot } from "@/lib/db";
import { toast } from "sonner";
import { track } from "@/lib/trackEvent";
import { takeReferralSource } from "@/lib/combineShare";

export const Route = createFileRoute("/onboarding/name")({
  component: OnboardingName,
});

function OnboardingName() {
  const navigate = useNavigate();
  useForceLightMode();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [hand, setHand] = useState<"right" | "left">("right");
  const [handicap, setHandicap] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) navigate({ to: "/login" });
    });
  }, [navigate]);

  const normalizedHandicap = handicap.trim().replace(/^\+/, "");
  const parsedHandicap = normalizedHandicap !== "" ? parseFloat(normalizedHandicap) : undefined;
  const isPlus = handicap.trim().startsWith("+");
  const effectiveHandicap = parsedHandicap !== undefined && isPlus ? -parsedHandicap : parsedHandicap;
  const handicapValid = handicap.trim() === "" || (parsedHandicap !== undefined && !isNaN(parsedHandicap) && effectiveHandicap! >= -10 && effectiveHandicap! <= 54);

  const handleContinue = async () => {
    if (!firstName.trim() || saving || !handicapValid) return;
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast("Session expired. Please sign in again.");
        setSaving(false);
        navigate({ to: "/login" });
        return;
      }
      await saveProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        handedness: hand === "right" ? "righty" : "lefty",
        createdDate: Date.now(),
        handicap: effectiveHandicap,
      });
      if (effectiveHandicap !== undefined) await saveHandicapSnapshot(effectiveHandicap);
      // Tells the founder about the new signup, now that the name is saved.
      // Fire and forget: the server sends it once, and a 30 minute sweep
      // covers this call failing.
      fetch("/api/notify-signup", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        keepalive: true,
      }).catch(() => {});
      // Signed up from a shared Combine score: logged once, as a usage event
      const ref = takeReferralSource();
      if (ref) track("signup_referred", ref.code ? { source: ref.source, code: ref.code } : { source: ref.source });
      navigate({ to: "/onboarding/bag" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      console.error("Onboarding save failed:", msg);
      toast(`Save failed: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col px-6">
      <div className="h-11" />

      {/* Step header */}
      <div className="flex items-center justify-between pt-6">
        <button onClick={() => navigate({ to: "/onboarding/signup" })} aria-label="Back" className="text-muted-foreground -ml-1 p-1">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Step 2 of 3</p>
        <div className="w-8" />
      </div>

      {/* Content */}
      <div className="mt-7">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Tell us</p>
        <h1 className="mt-2 font-display text-[38px] leading-[1.0] tracking-[-0.01em]">
          What should<br />we call you?
        </h1>
      </div>

      {/* Name inputs */}
      <div className="mt-8 space-y-6">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground mb-2">First name</p>
          <input
            type="text"
            value={firstName}
            onChange={e => setFirstName(e.target.value)}
            placeholder="First name"
            className="w-full bg-transparent border-0 border-b-2 border-primary outline-none font-display text-[40px] leading-none tracking-[-0.01em] pb-1.5 placeholder:text-muted-foreground/30"
            autoFocus
          />
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground mb-2">Last name</p>
          <input
            type="text"
            value={lastName}
            onChange={e => setLastName(e.target.value)}
            placeholder="Last name"
            className="w-full bg-transparent border-0 border-b-2 border-border outline-none font-display text-[40px] leading-none tracking-[-0.01em] pb-1.5 placeholder:text-muted-foreground/30"
          />
        </div>
        <p className="text-[12px] text-muted-foreground">Your first name is used in games. Both appear on your profile.</p>
      </div>

      {/* Handedness */}
      <div className="mt-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground mb-2.5">You play</p>
        <div className="grid grid-cols-2 gap-2.5">
          {(["right", "left"] as const).map(h => (
            <button
              key={h}
              onClick={() => setHand(h)}
              aria-pressed={hand === h}
              className={
                hand === h
                  ? "h-16 rounded-[14px] bg-primary text-white font-bold text-[14.5px] uppercase tracking-[0.06em] transition-colors"
                  : "h-16 rounded-[14px] bg-card border border-border text-foreground font-bold text-[14.5px] uppercase tracking-[0.06em] transition-colors active:bg-muted"
              }
            >
              {h === "right" ? "Righty" : "Lefty"}
            </button>
          ))}
        </div>
      </div>

      {/* Handicap */}
      <div className="mt-8">
        <div className="flex items-baseline justify-between mb-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Handicap index</p>
          <p className="text-[11px] text-muted-foreground">Optional</p>
        </div>
        <input
          type="text"
          inputMode="decimal"
          value={handicap}
          onChange={e => setHandicap(e.target.value)}
          placeholder="e.g. 14.2 or +2"
          className={`w-full bg-transparent border-0 border-b-2 outline-none font-display text-[40px] leading-none tracking-[-0.01em] pb-1.5 placeholder:text-muted-foreground/30 ${
            !handicapValid ? "border-destructive" : "border-border"
          }`}
        />
        {!handicapValid && (
          <p className="mt-1.5 text-[12px] text-destructive font-medium">Enter a valid handicap index (+10 to 54).</p>
        )}
      </div>

      <div className="flex-1" />

      <div className="pb-10">
        <button
          onClick={handleContinue}
          disabled={!firstName.trim() || saving || !handicapValid}
          className="h-14 w-full rounded-[14px] bg-primary text-white font-bold text-[14px] uppercase tracking-[0.06em] disabled:opacity-40 active:opacity-90 transition-opacity"
        >
          {saving ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Saving…
            </span>
          ) : "Continue"}
        </button>
      </div>
    </div>
  );
}
