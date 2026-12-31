import { useEffect, useState } from "react";
import { Check, MailCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { changeEmail, sendVerifyEmail } from "@/lib/verifyEmail";
import { CARD_SURFACE, IconTile, SOFT_TILE } from "@/components/NavCard";

// Resend, and fix a mistyped email. Used by the card below, the setup
// checklist and Profile.
export function VerifyEmailPanel({ className }: { className?: string }) {
  const { user, refreshEmailVerified } = useAuth();
  const [email, setEmail] = useState(user?.email ?? "");
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (user?.email) setEmail(user.email); }, [user?.email]);

  const run = async (work: () => Promise<{ verified?: boolean; email?: string }>) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const result = await work();
      if (result.verified) { await refreshEmailVerified(); return; }
      if (result.email) setEmail(result.email);
      setEditing(false);
      setNote({ ok: true, text: "Sent. Check your inbox, and spam too." });
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "Something went wrong. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("text-left", className)}>
      {editing ? (
        <form
          onSubmit={(e) => { e.preventDefault(); void run(() => changeEmail(input.trim())); }}
          className="flex gap-2"
        >
          <input
            type="email"
            autoComplete="email"
            autoFocus
            aria-label="Correct email address"
            placeholder="you@example.com"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-[12px] border border-border bg-background px-3 text-[16px] outline-none focus:border-primary"
          />
          <button type="submit" disabled={busy || !input.trim()} className="h-11 shrink-0 rounded-[12px] bg-primary px-4 text-primary-foreground disabled:opacity-40 type-chip">
            {busy ? "Saving…" : "Save"}
          </button>
        </form>
      ) : (
        <>
          <p className="text-[13px] leading-snug text-muted-foreground">
            Tap the button in the email we sent to <span className="font-semibold text-foreground break-all">{email}</span>. It lets you reset your password and get your weekly recap.
          </p>
          <div className="mt-3 flex items-center gap-4">
            <button type="button" onClick={() => run(sendVerifyEmail)} disabled={busy} className="h-10 rounded-[12px] bg-primary px-4 text-primary-foreground disabled:opacity-40 type-chip">
              {busy ? "Sending…" : "Resend email"}
            </button>
            <button type="button" onClick={() => { setInput(email); setNote(null); setEditing(true); }} className="py-2 text-[13px] font-semibold text-primary">
              Wrong email? Fix it
            </button>
          </div>
        </>
      )}
      {note && (
        <p role="status" className={cn("mt-2 flex items-center gap-1.5 text-[13px] font-semibold", note.ok ? "text-[var(--ok)]" : "text-destructive")}>
          {note.ok && <Check className="h-3.5 w-3.5 shrink-0" />} {note.text}
        </p>
      )}
    </div>
  );
}

const LATER_KEY = "range-rat:verify-later";
const LATER_MS = 3 * 24 * 60 * 60 * 1000;

// Shown on the done screen after a saved session, until the email is
// verified. Closing it keeps it away for 3 days; the checklist and Profile
// still have it.
export function VerifyEmailCard({ className }: { className?: string }) {
  const { emailVerified } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try { return Date.now() - Number(localStorage.getItem(LATER_KEY) ?? 0) < LATER_MS; } catch { return false; }
  });
  if (emailVerified !== false || hidden) return null;

  const later = () => {
    setHidden(true);
    try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch {}
  };

  return (
    <div className={cn(CARD_SURFACE, "relative w-full p-4", className)}>
      <button type="button" onClick={later} aria-label="Not now" className="absolute right-3 top-3 p-1 text-muted-foreground">
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-center gap-3 pr-8 text-left">
        <IconTile Icon={MailCheck} size="sm" className={SOFT_TILE} />
        <p className="type-card-sm">Verify your email</p>
      </div>
      <VerifyEmailPanel className="mt-2" />
    </div>
  );
}
