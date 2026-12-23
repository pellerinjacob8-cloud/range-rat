import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, ChevronLeft, MailCheck, Check } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { supabase } from "@/lib/supabase";
import { finishSignup, parseHandicap, setSignupBusy } from "@/lib/signup";
import { useTurnstile } from "@/components/Turnstile";

export const Route = createFileRoute("/onboarding/signup")({
  component: OnboardingSignup,
});

function validateEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function PasswordInput({
  value,
  onChange,
  onBlur,
  placeholder,
  autoComplete,
  hasError,
}: {
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  placeholder: string;
  autoComplete: string;
  hasError?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={onBlur}
        aria-label="Password"
        className={`h-[52px] w-full rounded-[14px] border bg-card px-4 pr-12 text-[16px] outline-none transition-colors ${
          hasError ? "border-destructive focus:border-destructive" : "border-border focus:border-primary"
        }`}
      />
      <button
        type="button"
        onClick={() => setShow(s => !s)}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
        tabIndex={-1}
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

// ── Code entry screen ─────────────────────────────────────────────────────────
function CodeEntryScreen({
  email,
  onVerified,
  onBack,
}: {
  email: string;
  onVerified: () => Promise<void>;
  onBack: () => void;
}) {
  const { verifyOtp, resendVerification } = useAuth();
  const { widget, getToken } = useTurnstile();
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    inputsRef.current[0]?.focus();
  }, []);

  const submitCode = async (code: string) => {
    setVerifying(true);
    setError(null);
    const { error: otpError } = await verifyOtp(email, code);
    if (otpError) {
      setVerifying(false);
      setError("That code is incorrect or expired. Try again.");
      setDigits(["", "", "", "", "", ""]);
      inputsRef.current[0]?.focus();
      return;
    }
    await onVerified();
  };

  const handleChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      // Allow clearing
      const next = [...digits];
      next[index] = "";
      setDigits(next);
      return;
    }
    // Handle paste of full code into one box
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      chars.forEach((c, i) => { next[i] = c; });
      setDigits(next);
      const lastIdx = Math.min(chars.length, 6) - 1;
      inputsRef.current[lastIdx]?.focus();
      if (chars.length === 6) submitCode(next.join(""));
      return;
    }
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    setError(null);
    if (index < 5) inputsRef.current[index + 1]?.focus();
    if (index === 5 && next.every(d => d !== "")) submitCode(next.join(""));
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setResending(true);
    setError(null);
    const { error: resendError } = await resendVerification(email, await getToken());
    setResending(false);
    if (resendError) { setError(resendError); return; }
    setResent(true);
    setCooldown(45);
    setTimeout(() => setResent(false), 4000);
  };

  const allFilled = digits.every(d => d !== "");

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
      <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-5">
        <MailCheck className="h-8 w-8 text-primary" />
      </div>

      <h1 className="type-title mb-3">Enter your code</h1>

      <p className="text-[15px] text-muted-foreground leading-relaxed max-w-xs mb-2">
        We sent a 6-digit code to
      </p>
      <p className="text-[15px] font-semibold text-foreground mb-7 max-w-xs break-all">{email}</p>

      <div className="flex gap-2 mb-5">
        {digits.map((digit, i) => (
          <input
            key={i}
            ref={el => { inputsRef.current[i] = el; }}
            type="text"
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={6}
            value={digit}
            onChange={e => handleChange(i, e.target.value)}
            onKeyDown={e => handleKeyDown(i, e)}
            disabled={verifying}
            className={`h-14 w-12 rounded-[12px] border-2 bg-card text-center font-display text-[26px] outline-none transition-colors ${
              error ? "border-destructive" : digit ? "border-primary" : "border-border focus:border-primary"
            }`}
          />
        ))}
      </div>

      {verifying && (
        <p className="text-[13px] text-muted-foreground mb-4 flex items-center justify-center gap-2">
          <span className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground border-t-transparent animate-spin" />
          Verifying...
        </p>
      )}
      {error && !verifying && (
        <p className="text-[15px] font-semibold text-destructive mb-4 max-w-xs">{error}</p>
      )}
      {resent && (
        <p className="text-[15px] font-semibold text-[var(--ok)] mb-4 flex items-center justify-center gap-1.5"><Check className="h-4 w-4" /> New code sent</p>
      )}

      <button
        onClick={() => submitCode(digits.join(""))}
        disabled={!allFilled || verifying}
        className="h-14 w-full max-w-xs rounded-[14px] bg-primary text-white mb-4 disabled:opacity-40 active:opacity-90 transition-opacity type-button"
      >
        Verify
      </button>

      {widget}
      <button
        onClick={handleResend}
        disabled={resending || cooldown > 0}
        className="text-[13px] text-muted-foreground disabled:opacity-50 p-2 -m-2 mb-2"
      >
        {resending ? "Sending..." : cooldown > 0 ? `Resend in ${cooldown}s` : "Didn't get it? Resend code"}
      </button>

      <button onClick={onBack} className="text-[13px] text-muted-foreground p-2 -m-2">
        Use a different email
      </button>
    </div>
  );
}

// ── Main signup screen ────────────────────────────────────────────────────────
// One screen: first name, email, password and an optional handicap. The bag,
// yardages and home screen steps wait in the Get started list.
const FIELD = "h-[52px] w-full rounded-[14px] border bg-card px-4 text-[16px] outline-none transition-colors";
const FIELD_OK = "border-border focus:border-primary";
const FIELD_BAD = "border-destructive focus:border-destructive";

function OnboardingSignup() {
  const navigate = useNavigate();
  useForceLightMode();
  const { signUp } = useAuth();
  const { widget, getToken } = useTurnstile();

  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [handicap, setHandicap] = useState("");
  const [touched, setTouched] = useState({ email: false, password: false, handicap: false });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [awaitingCode, setAwaitingCode] = useState(false);
  // The account exists but the last save failed: Create account only retries that
  const accountReady = useRef(false);

  const emailValid = validateEmail(email.trim());
  const passwordValid = password.length >= 8;
  const hcp = parseHandicap(handicap);
  const canSubmit = !!firstName.trim() && emailValid && passwordValid && hcp.valid && !loading;

  // On success this leaves the page, so it only returns after a failure.
  const finish = async () => {
    accountReady.current = true;
    setAwaitingCode(false);
    setLoading(true);
    try {
      await finishSignup(firstName, hcp.value);
    } catch {
      setLoading(false);
      setError("Your account is ready, but we couldn't save your name. Check your connection and tap Create account again.");
    }
  };

  const submit = async () => {
    setTouched({ email: true, password: true, handicap: true });
    setError(null);
    if (!canSubmit) return;
    setLoading(true);
    // Keeps AuthGate from moving the new session off this screen mid save
    setSignupBusy(true);
    if (accountReady.current) { await finish(); return; }

    const { error: signUpError } = await signUp(email.trim(), password, {
      firstName: firstName.trim(), handicap: hcp.value, captchaToken: await getToken(),
    });
    if (signUpError) {
      setSignupBusy(false);
      setLoading(false);
      setError(signUpError);
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (data.session) { await finish(); return; }
    // Confirm email is on in Supabase: collect the 6-digit code in-app
    setLoading(false);
    setAwaitingCode(true);
  };

  if (awaitingCode) {
    return (
      <CodeEntryScreen
        email={email.trim()}
        onVerified={finish}
        onBack={() => { setSignupBusy(false); setAwaitingCode(false); }}
      />
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
      className="min-h-screen bg-background flex flex-col px-6 pt-[env(safe-area-inset-top)]"
    >
      <div className="pt-6">
        <button type="button" onClick={() => navigate({ to: "/onboarding/welcome" })} className="text-muted-foreground -ml-1 p-1" aria-label="Back">
          <ChevronLeft className="h-6 w-6" />
        </button>
      </div>

      <h1 className="mt-4 type-title">Create your account</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">Free. Takes less than a minute.</p>

      <div className="mt-6 space-y-4">
        <div>
          <label htmlFor="su-name" className="mb-2 block text-muted-foreground type-tag">First name</label>
          <input
            id="su-name"
            type="text"
            autoComplete="given-name"
            maxLength={40}
            placeholder="First name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className={`${FIELD} ${FIELD_OK}`}
          />
        </div>

        <div>
          <label htmlFor="su-email" className="mb-2 block text-muted-foreground type-tag">Email</label>
          <input
            id="su-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: email.length > 0 }))}
            className={`${FIELD} ${touched.email && !emailValid ? FIELD_BAD : FIELD_OK}`}
          />
          {touched.email && !emailValid && (
            <p className="mt-1.5 text-[13px] text-destructive font-medium">Enter a valid email address.</p>
          )}
        </div>

        <div>
          <p className="mb-2 text-muted-foreground type-tag">Password</p>
          <PasswordInput
            value={password}
            onChange={setPassword}
            onBlur={() => setTouched((t) => ({ ...t, password: password.length > 0 }))}
            placeholder="At least 8 characters"
            autoComplete="new-password"
            hasError={touched.password && !passwordValid}
          />
          {touched.password && !passwordValid && (
            <p className="mt-1.5 text-[13px] text-destructive font-medium">Use at least 8 characters.</p>
          )}
        </div>

        <div>
          <label htmlFor="su-hcp" className="mb-2 flex items-baseline justify-between text-muted-foreground">
            <span className="type-tag">Handicap</span>
            <span className="text-[11px]">Optional</span>
          </label>
          <input
            id="su-hcp"
            type="text"
            autoComplete="off"
            placeholder="14.2 or +2"
            value={handicap}
            onChange={(e) => setHandicap(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, handicap: true }))}
            className={`${FIELD} ${touched.handicap && !hcp.valid ? FIELD_BAD : FIELD_OK}`}
          />
          {touched.handicap && !hcp.valid && (
            <p className="mt-1.5 text-[13px] text-destructive font-medium">Enter a handicap from +10 to 54, or leave it empty.</p>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-[12px] bg-destructive/10 border border-destructive/20 px-4 py-3">
            <p className="text-[13px] font-semibold text-destructive">{error}</p>
          </div>
        )}
      </div>

      <div className="flex-1" />

      <div className="pb-10 pt-6">
        {widget}
        <button
          type="submit"
          disabled={!canSubmit}
          className="h-14 w-full rounded-[14px] bg-primary text-white disabled:opacity-40 active:opacity-90 transition-opacity type-button"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Creating account…
            </span>
          ) : "Create account"}
        </button>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
          By creating an account you agree to our{" "}
          <Link to="/terms" className="text-primary font-semibold">Terms</Link>{" "}and{" "}
          <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>.
        </p>
        <div className="mt-3 flex items-center justify-center gap-1 text-[13px] text-muted-foreground">
          <span>Already have an account ·</span>
          <button type="button" onClick={() => navigate({ to: "/login" })} className="text-primary font-semibold">Sign in</button>
        </div>
      </div>
    </form>
  );
}
