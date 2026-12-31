import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ChevronLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useForceLightMode } from "@/hooks/useForceLightMode";
import { useTurnstile } from "@/components/Turnstile";
import { GoogleButton } from "@/components/GoogleButton";
import { takeGoogleError } from "@/lib/googleSignIn";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function PasswordInput({
  value,
  onChange,
  onKeyDown,
  autoComplete,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  autoComplete: string;
  placeholder: string;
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
        onKeyDown={onKeyDown}
        className="h-[52px] w-full rounded-[14px] border border-border bg-card px-4 pr-12 text-[16px] outline-none focus:border-primary transition-colors"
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

// ── Forgot password screen ────────────────────────────────────────────────────
function ForgotPasswordScreen({ onBack }: { onBack: () => void }) {
  const { resetPassword } = useAuth();
  const { widget, getToken } = useTurnstile();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    const { error } = await resetPassword(email.trim(), await getToken());
    setLoading(false);
    if (error) { setError(error); return; }
    setSent(true);
  };

  if (sent) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-5">
          <KeyRound className="h-8 w-8 text-primary" />
        </div>
        <h1 className="type-title mb-3">Check your email</h1>
        <p className="text-[15px] text-muted-foreground leading-relaxed max-w-xs mb-8">
          We sent a password reset link to <strong>{email}</strong>.
        </p>
        <button
          onClick={onBack}
          className="h-14 w-full max-w-xs rounded-[14px] bg-primary text-white type-button"
        >
          Back to Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col px-6">
      <div className="h-14" />
      <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full">
        <button onClick={onBack} className="self-start text-[13px] text-muted-foreground -ml-1 mb-8 flex items-center gap-1">
          <ChevronLeft className="h-5 w-5" /> Back to sign in
        </button>

        <h1 className="type-title mb-2">
          Reset password
        </h1>
        <p className="text-[15px] text-muted-foreground mb-8">
          Enter your email and we'll send you a reset link.
        </p>

        <input
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") submit(); }}
          className="h-[52px] w-full rounded-[14px] border border-border bg-card px-4 text-[16px] outline-none focus:border-primary transition-colors"
        />

        {error && (
          <div className="mt-3 rounded-[12px] bg-destructive/10 border border-destructive/20 px-4 py-3">
            <p className="text-[13px] font-semibold text-destructive">{error}</p>
          </div>
        )}

        {widget}
        <button
          onClick={submit}
          disabled={loading || !email.trim()}
          className="mt-5 h-14 w-full rounded-[14px] bg-primary text-white disabled:opacity-40 active:opacity-90 transition-opacity type-button"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Sending…
            </span>
          ) : "Send Reset Link"}
        </button>
      </div>
    </div>
  );
}

// ── Main login page ───────────────────────────────────────────────────────────
function LoginPage() {
  const navigate = useNavigate();
  const [view, setView] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const { widget, getToken } = useTurnstile();
  useForceLightMode();

  // Back from Google without signing in
  useEffect(() => { const message = takeGoogleError(); if (message) setError(message); }, []);

  const resetForm = () => { setEmail(""); setPassword(""); setError(null); };

  const submit = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError("Please fill in all fields.");
      return;
    }
    setLoading(true);
    const { error } = await signIn(email.trim(), password, await getToken());
    setLoading(false);
    if (error) { setError(error); return; }
    // AuthGate handles redirect after sign-in
  };

  if (view === "forgot") {
    return <ForgotPasswordScreen onBack={() => { setView("signin"); resetForm(); }} />;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col px-6">
      <div className="h-14" />

      <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full">
        <img
          src="/brand/logo-navy-trim.png"
          alt="Range Rat"
          className="h-16 w-auto self-start mb-8 dark:hidden"
        />
        <img src="/brand/logo-white-solid.png" alt="Range Rat" className="h-16 w-auto self-start mb-8 hidden dark:block" />

        <h1 className="type-title mb-1">
          Welcome back
        </h1>
        <p className="text-[15px] text-muted-foreground mb-8">Sign in to continue.</p>

        <div className="space-y-3">
          <input
            type="email"
            autoComplete="email"
            placeholder="Email"
            aria-label="Email address"
            value={email}
            onChange={e => setEmail(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") submit(); }}
            className="h-[52px] w-full rounded-[14px] border border-border bg-card px-4 text-[16px] outline-none focus:border-primary transition-colors"
          />
          <PasswordInput
            value={password}
            onChange={setPassword}
            onKeyDown={e => { if (e.key === "Enter") submit(); }}
            autoComplete="current-password"
            placeholder="Password"
          />
        </div>

        <div className="mt-2 text-right">
          <button
            type="button"
            onClick={() => { setView("forgot"); resetForm(); }}
            className="text-[13px] text-primary font-semibold p-2 -m-2"
          >
            Forgot password?
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-[12px] bg-destructive/10 border border-destructive/20 px-4 py-3">
            <p className="text-[13px] font-semibold text-destructive">{error}</p>
          </div>
        )}

        {widget}
        <button
          onClick={submit}
          disabled={loading || !email.trim() || !password}
          className="mt-5 h-14 w-full rounded-[14px] bg-primary text-white disabled:opacity-40 active:opacity-90 transition-opacity type-button"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Signing in…
            </span>
          ) : "Sign In"}
        </button>

        <div className="my-5 flex items-center gap-3 text-[13px] text-muted-foreground">
          <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
        </div>
        <GoogleButton returnTo="/login" onError={setError} />
        {/* Google makes an account here for someone who doesn't have one */}
        <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
          By continuing with Google you agree to our{" "}
          <Link to="/terms" className="text-primary font-semibold">Terms</Link>{" "}and{" "}
          <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>.
        </p>

        <button
          type="button"
          onClick={() => navigate({ to: "/onboarding/welcome" })}
          className="mt-4 text-center text-[13px] text-muted-foreground py-2"
        >
          Don't have an account?{" "}
          <span className="text-primary font-semibold">Sign up</span>
        </button>
      </div>
    </div>
  );
}
