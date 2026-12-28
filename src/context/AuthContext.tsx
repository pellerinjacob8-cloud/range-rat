import { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { fetchEmailVerified, syncEmailVerified } from "@/lib/verifyEmail";
import { captchaMessage } from "@/components/Turnstile";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isPro: boolean;
  // null: unknown, or the quick signup migration hasn't run
  emailVerified: boolean | null;
  signUp: (email: string, password: string, details: { firstName: string; handicap?: number; captchaToken?: string }) => Promise<{ error: string | null }>;
  signIn: (email: string, password: string, captchaToken?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  verifyOtp: (email: string, token: string) => Promise<{ error: string | null }>;
  resendVerification: (email: string, captchaToken?: string) => Promise<{ error: string | null }>;
  resetPassword: (email: string, captchaToken?: string) => Promise<{ error: string | null }>;
  refreshProStatus: () => Promise<void>;
  refreshEmailVerified: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);

  const fetchProStatus = async (userId: string) => {
    // maybeSingle: a brand-new user has no profile row yet, and single()
    // would return a 406 (shows as an API gateway warning).
    const { data } = await supabase
      .from("profiles")
      .select("is_pro")
      .eq("id", userId)
      .maybeSingle();
    setIsPro(data?.is_pro ?? false);
  };

  const refreshProStatus = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await fetchProStatus(user.id);
  };

  const userId = session?.user.id ?? null;
  const refreshEmailVerified = async () => {
    if (userId) setEmailVerified(await fetchEmailVerified(userId).catch(() => null));
  };
  useEffect(() => {
    setEmailVerified(null);
    if (!userId) return;
    let live = true;
    fetchEmailVerified(userId).then((v) => { if (live) setEmailVerified(v); }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  // Confirmed with a signup code or link, but not marked verified: the call at
  // the end of signup got lost, or a link skipped it. The server decides. An
  // email confirmed as the account was made proves nothing, so don't ask then.
  const confirmedAt = session?.user.email_confirmed_at;
  const createdAt = session?.user.created_at;
  const provedEmail = !!confirmedAt && !!createdAt && Date.parse(confirmedAt) - Date.parse(createdAt) > 2000;
  useEffect(() => {
    if (!userId || emailVerified !== false || !provedEmail) return;
    let live = true;
    void syncEmailVerified().then((ok) => { if (live && ok) setEmailVerified(true); });
    return () => { live = false; };
  }, [userId, emailVerified, provedEmail]);
  // The link opens in the mail app or another tab, so check again on return.
  useEffect(() => {
    if (!userId || emailVerified !== false) return;
    let live = true;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      fetchEmailVerified(userId).then((v) => { if (live && v) setEmailVerified(true); }).catch(() => {});
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [userId, emailVerified]);

  useEffect(() => {
    const initAuth = async () => {
      // supabase-js refreshes expired tokens itself; forcing refreshSession()
      // here rotates the refresh token on every load and can race with other
      // tabs doing the same, which signs the user out at random.
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      // Wait for Pro status so ProGate doesn't flash the upgrade modal at Pro users
      if (data.session?.user) await fetchProStatus(data.session.user.id).catch(() => {});

      setLoading(false);
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        fetchProStatus(session.user.id);
        import("@/lib/db").then(({ migrateFromLocalStorage }) => migrateFromLocalStorage());
      } else {
        setIsPro(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signUp: AuthContextValue["signUp"] = async (email, password, { firstName, handicap, captchaToken }) => {
    const taken = "An account with this email already exists. Please sign in instead.";
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm`,
        captchaToken,
        // Saved to the profile as the account is created (handle_new_user), so
        // the welcome email can use the name.
        data: { first_name: firstName, ...(handicap !== undefined ? { handicap: String(handicap) } : {}) },
      },
    });
    if (error) return { error: error.code === "user_already_exists" ? taken : captchaMessage(error.message) };
    if (data.user && data.user.identities?.length === 0) return { error: taken };
    return { error: null };
  };

  const signIn = async (email: string, password: string, captchaToken?: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
    return { error: error ? captchaMessage(error.message) : null };
  };

  const signOut = async () => {
    try {
      localStorage.removeItem("rangeRat_profile");
      localStorage.removeItem("rangeRat_onboarding_complete");
      localStorage.removeItem("rangeRat_handicap");
      localStorage.removeItem("range-rat:session-count");
      localStorage.removeItem("range-rat:run-again");
    } catch {}
    await supabase.auth.signOut();
  };

  const verifyOtp = async (email: string, token: string) => {
    const { error } = await supabase.auth.verifyOtp({ email, token: token.trim(), type: "signup" });
    return { error: error?.message ?? null };
  };

  const resendVerification = async (email: string, captchaToken?: string) => {
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { captchaToken } });
    return { error: error ? captchaMessage(error.message) : null };
  };

  const resetPassword = async (email: string, captchaToken?: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken,
    });
    return { error: error ? captchaMessage(error.message) : null };
  };

  return (
    <AuthContext.Provider value={{
      session,
      user: session?.user ?? null,
      loading,
      isPro,
      emailVerified,
      signUp,
      signIn,
      signOut,
      verifyOtp,
      resendVerification,
      resetPassword,
      refreshProStatus,
      refreshEmailVerified,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
