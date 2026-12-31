import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Mail } from "lucide-react";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Range Rat: Support" },
      { name: "description", content: "Get help with Range Rat." },
    ],
  }),
  component: SupportPage,
});

const EMAIL = "support@rangeratapp.com";

// Public, like Terms and Privacy (see AuthGate).
function SupportPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background px-6 pb-16 pt-[env(safe-area-inset-top)]">
      <div className="max-w-2xl mx-auto">
        <div className="pt-6 flex items-center">
          <button type="button" onClick={() => navigate({ to: "/" })} className="text-muted-foreground -ml-1 p-1" aria-label="Back">
            <ChevronLeft className="h-6 w-6" />
          </button>
        </div>

        <h1 className="mt-4 type-title">Support</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Question, problem or idea? Send us an email.</p>

        <a href={`mailto:${EMAIL}`} className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-primary-foreground active:opacity-90 type-button">
          <Mail className="h-5 w-5" aria-hidden="true" />
          Email support
        </a>
        <p className="mt-2 text-center text-[13px] text-muted-foreground">{EMAIL}</p>

        <div className="mt-10 space-y-7 text-[15px] leading-relaxed">
          <Answer title="Can't sign in">
            Tap Forgot password on the <Link to="/login" className="text-primary font-semibold">sign in screen</Link> to
            set a new one. If you signed up with Google, use Continue with Google.
          </Answer>
          <Answer title="Cancel or change Pro">
            Open Profile and tap Manage subscription. You keep Pro until the end of the period you paid for.
          </Answer>
          <Answer title="Delete your account">
            Open Profile and tap Delete account at the bottom. It removes your account and golf data
            right away and cancels Pro.
          </Answer>
        </div>

        <p className="mt-10 text-[13px] text-muted-foreground">
          <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>{" "}and{" "}
          <Link to="/terms" className="text-primary font-semibold">Terms of Service</Link>
        </p>
      </div>
    </div>
  );
}

function Answer({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="type-card mb-1.5">{title}</h2>
      <p className="text-muted-foreground">{children}</p>
    </section>
  );
}
