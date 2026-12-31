import { Component, useEffect, useRef, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Outlet, Link, createRootRoute, useNavigate, useLocation } from "@tanstack/react-router";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { fetchProfileOrThrow } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { track } from "@/lib/trackEvent";
import { rememberEmailLanding, takeLandingPath } from "@/lib/combineShare";
import { isSignupBusy, skippedName } from "@/lib/signup";
import { InstallPrompt } from "@/components/InstallPrompt";
import { TourHost } from "@/components/Tour";
import { isTourOpen } from "@/lib/tour";
import { isFirstOpenToday, LogoSwing } from "@/components/LogoSwing";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="type-hero text-foreground">404</h1>
        <h2 className="mt-4 type-card text-foreground">Page not found</h2>
        <p className="mt-2 text-[15px] text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function AuthGate() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [hasProfile, setHasProfile] = useState<boolean | null>(null);
  // The profile couldn't be read, so we don't know if signup is finished
  const [profileFailed, setProfileFailed] = useState(false);
  const [profileTry, setProfileTry] = useState(0);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [slowSwing] = useState(isFirstOpenToday);

  useEffect(() => {
    const t = setTimeout(() => setMinTimeElapsed(true), slowSwing ? 1400 : 950);
    return () => clearTimeout(t);
  }, []);

  // Usage events: one tab_viewed per screen change (path only, never search
  // params). Logged-out visitors are skipped inside track().
  const lastTrackedPath = useRef<string | null>(null);
  useEffect(() => {
    if (loading || lastTrackedPath.current === pathname) return;
    lastTrackedPath.current = pathname;
    if (isTourOpen()) return; // Show me around opens screens by itself
    track("tab_viewed", { tab: pathname });
  }, [pathname, loading]);

  useEffect(() => {
    setProfileFailed(false);
    if (!session) { setHasProfile(null); return; }
    let live = true;
    const uid = session.user.id;
    try {
      const cachedUid = localStorage.getItem("rangeRat_profile_uid");
      if (cachedUid && cachedUid !== uid) {
        localStorage.removeItem("rangeRat_profile");
        localStorage.removeItem("rangeRat_onboarding_complete");
        localStorage.removeItem("rangeRat_profile_uid");
        localStorage.removeItem("rangeRat_handicap");
      }
      const cached = localStorage.getItem("rangeRat_profile");
      if (cached) {
        const p = JSON.parse(cached);
        if (p?.firstName?.trim()) {
          setHasProfile(true);
          return;
        }
      }
    } catch {}
    fetchProfileOrThrow().then((p) => {
      if (!live) return;
      const has = !!(p?.firstName?.trim()) || skippedName(session.user);
      if (has) {
        try {
          if (p) localStorage.setItem("rangeRat_profile", JSON.stringify(p));
          localStorage.setItem("rangeRat_profile_uid", uid);
          // Existing Supabase profile means onboarding was completed previously
          localStorage.setItem("rangeRat_onboarding_complete", "true");
        } catch {}
      } else {
        try {
          localStorage.removeItem("rangeRat_profile");
          localStorage.removeItem("rangeRat_onboarding_complete");
          localStorage.setItem("rangeRat_profile_uid", uid);
        } catch {}
      }
      setHasProfile(has);
    }).catch(() => {
      if (!live) return;
      // Never treat this as "no name": that would ask a member to sign up again
      if (!skippedName(session.user)) { setProfileFailed(true); return; }
      try {
        localStorage.setItem("rangeRat_profile_uid", uid);
        localStorage.setItem("rangeRat_onboarding_complete", "true");
      } catch {}
      setHasProfile(true);
    });
    return () => { live = false; };
  }, [session, profileTry]);

  useEffect(() => {
    if (loading) return;

    const isAuthRoute = pathname === "/login" || pathname === "/reset-password" || pathname === "/pro-welcome" || pathname === "/custom-session" || pathname === "/challenge" || pathname === "/take" || pathname.startsWith("/s/") || pathname.startsWith("/auth/");
    const isOnboarding = pathname.startsWith("/onboarding");
    // Public pages: they open without an account, or before signup is finished
    const isPublic = pathname === "/terms" || pathname === "/privacy" || pathname === "/support";

    // Signup is saving and leaves by itself when it's done
    if (isOnboarding && isSignupBusy()) return;

    if (!session) {
      if (!isAuthRoute && !isOnboarding && !isPublic) {
        // An email button opened while signed out: land there after sign in.
        rememberEmailLanding(pathname + window.location.search);
        navigate({ to: "/onboarding/welcome" });
      }
      return;
    }

    if (hasProfile === null) return;

    // Force unverified users to /auth/confirm (even from onboarding routes)
    if (session && !session.user.email_confirmed_at) {
      // Session token may be stale: refresh to check if email was verified elsewhere
      supabase.auth.refreshSession().then(({ data }) => {
        if (data.session?.user?.email_confirmed_at) return; // re-render will handle it
        if (!pathname.startsWith("/auth/confirm")) {
          navigate({ to: "/auth/confirm" });
        }
      });
      return;
    }

    const onboardingComplete = (() => { try { return localStorage.getItem("rangeRat_onboarding_complete") === "true"; } catch { return false; } })();

    // Push users INTO onboarding from outside it, but never police movement
    // BETWEEN onboarding steps (hasProfile state lags localStorage after save).
    if (!isAuthRoute && !isOnboarding && !isPublic && !hasProfile && !onboardingComplete) {
      navigate({ to: "/onboarding/name" });
    }

    // Signed in with no name yet (a new Google or email account): these
    // screens are only for guests, so go on to the last signup step
    if (session && !hasProfile && (pathname === "/onboarding/welcome" || pathname === "/onboarding/signup" || pathname === "/login")) {
      navigate({ to: "/onboarding/name" });
    }

    // Logged-in + fully set up → bounce off onboarding/login (not reset-password)
    // Only bounce once onboarding is explicitly complete, prevents kicking users
    // mid-flow when a Supabase token refresh re-runs this effect after name is saved.
    // The bag picker stays open: the Get started list links to it.
    if (hasProfile && onboardingComplete && (pathname === "/login" || (isOnboarding && pathname !== "/onboarding/bag"))) {
      // Came from a shared session page: go to that session
      const landing = takeLandingPath();
      if (landing !== "/") window.location.replace(landing);
      else navigate({ to: "/" });
    }
  }, [session, loading, pathname, navigate, hasProfile]);

  // Signup stays on screen while its new session loads, so it can finish
  const signupOpen = pathname === "/onboarding/name" || (pathname === "/onboarding/signup" && isSignupBusy());
  if (loading || (session && hasProfile === null && !signupOpen) || !minTimeElapsed) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center px-8 relative">
        <LogoSwing className="h-28 w-28" slow={slowSwing} />
        {profileFailed && hasProfile === null ? (
          <div role="alert" className="absolute bottom-12 left-0 right-0 px-8">
            <p className="text-[15px] text-muted-foreground">We couldn't load your account. Check your connection.</p>
            <button type="button" onClick={() => setProfileTry((n) => n + 1)} className="mt-4 h-14 w-full max-w-xs rounded-[14px] bg-primary text-primary-foreground type-button">
              Try again
            </button>
          </div>
        ) : (
          <div className="absolute bottom-12 left-0 right-0 flex justify-center">
            <div className="h-6 w-6 rounded-full border-[2.5px] border-border border-t-primary animate-spin" />
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Outlet />
      {session && <InstallPrompt />}
      {session && <TourHost />}
    </>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("App crash:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background px-6">
          <div className="max-w-sm text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
              <span className="text-2xl">!</span>
            </div>
            <h1 className="type-card">Something went wrong</h1>
            <p className="mt-2 text-[15px] text-muted-foreground">
              An unexpected error occurred. Tap below to reload.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 h-12 w-full rounded-[14px] bg-primary text-primary-foreground active:opacity-90 transition-opacity type-button"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RootComponent() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </ErrorBoundary>
  );
}
