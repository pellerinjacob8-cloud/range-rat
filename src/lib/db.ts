/**
 * Supabase data layer, replaces localStorage for all persistent user data.
 * Falls back gracefully if the user is not logged in.
 */
import { supabase } from "./supabase";
import type { GenerateInput, SessionDrill } from "./drills";
import type { PracticeArea } from "./areas";
import type { CombineAttempt } from "./combine";
import type { TestAttempt } from "./tests";
import { parseSavedScores, type SavedBlockScores } from "./blockScores";
import type { CustomTest, CustomTestAttempt } from "./customTests";

async function getLocalUser() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user ?? null;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface Profile {
  firstName: string;
  lastName: string;
  handedness?: "lefty" | "righty";
  createdDate: number;
  theme?: "light" | "dark";
  handicap?: number;
}

export type RoundType = "course" | "sim";

// handicap_history rows: an index update ("index", always has a handicap) or a
// round played ("round", course or sim, no handicap). Before
// supabase-migration-rounds.sql runs, rows with any stat count as rounds.
export interface HandicapSnapshot {
  id: string;
  kind: "index" | "round";
  roundType?: RoundType;
  holes?: 9 | 18;
  handicap?: number;
  gir?: number;
  fairways?: number;
  putts?: number;
  upAndDowns?: number;
  recordedAt: string;   // the day played (noon, phone time)
  loggedAt?: string;    // when it was saved (supabase-migration-round-logged-at.sql); missing on older rows
}

export interface SavedSession {
  id: string;
  completedAt: string;
  filters: { goal: string; bucket: string; time: number };
  totalBalls: number;
  drillCount: number;
  area?: PracticeArea; // absent on legacy rows = "range"
  makes?: number;      // putting sessions only: total putts made / holed
  attempts?: number;   // putting sessions only: total putts attempted (== totalBalls)
  practiceAreas?: string[]; // range sessions: areas covered (needs supabase-migration-practice-areas.sql)
  blockScores?: SavedBlockScores; // custom sessions with scored blocks (needs supabase-migration-block-scores.sql)
}

export interface Club {
  id: string;
  name: string;
  type: string;
  brand?: string;
  model?: string;
  parentSetId?: string;
  ironNumber?: number;
  sortOrder?: number;
}

export type SwingYardages = {
  halfSwing: number | null;
  threeQuarterSwing: number | null;
  fullSwing: number | null;
};

export type YardageMap = Record<string, SwingYardages>;

export interface Favorite {
  id: string;
  name: string;
  sessionInput: GenerateInput | null;
  session: SessionDrill[];
  createdAt: number;
}

// ─── Profile ──────────────────────────────────────────────────────────────────

export async function fetchProfile(): Promise<Profile | null> {
  return fetchProfileOrThrow().catch(() => null);
}

// Same, but a failed read throws instead of looking like an account with no
// profile. AuthGate needs to know which one it is.
export async function fetchProfileOrThrow(): Promise<Profile | null> {
  const user = await getLocalUser();
  if (!user) return null;

  // maybeSingle: returns null (not a 406 error) when the profile row doesn't
  // exist yet, e.g. a new user mid-onboarding.
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  return {
    firstName: data.first_name ?? "",
    lastName: data.last_name ?? "",
    handedness: data.handedness ?? undefined,
    createdDate: data.created_date ?? Date.now(),
    theme: (data.theme as "light" | "dark") ?? undefined,
    handicap: data.handicap ?? undefined,
  };
}

export async function saveProfile(profile: Partial<Profile>): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("No active session");

  const { error } = await supabase.from("profiles").upsert({
    id: user.id,
    first_name: profile.firstName ?? "",
    last_name: profile.lastName ?? "",
    handedness: profile.handedness ?? null,
    created_date: profile.createdDate ?? Date.now(),
    theme: profile.theme ?? null,
    // Only write handicap when the caller includes the key. Passing it as
    // undefined still clears it (removing the last round does that).
    ...("handicap" in profile ? { handicap: profile.handicap ?? null } : {}),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);

  // Keep localStorage in sync so loadProfileName() still works for nav
  try {
    localStorage.setItem("rangeRat_profile", JSON.stringify({
      firstName: profile.firstName ?? "",
      lastName: profile.lastName ?? "",
      handedness: profile.handedness,
      createdDate: profile.createdDate ?? Date.now(),
    }));
  } catch {}
}

// The last signup step: writes only what was given, so nothing else saved on
// the profile can be cleared by it. The row is made with the account.
export async function saveSignupDetails(firstName: string, handicap: number | undefined): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("No active session");
  const { data, error } = await supabase
    .from("profiles")
    .update({
      ...(firstName ? { first_name: firstName } : {}),
      ...(handicap !== undefined ? { handicap } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id)
    .select("first_name, last_name, handedness, created_date")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    await saveProfile({ firstName, ...(handicap !== undefined ? { handicap } : {}) });
    return;
  }
  try {
    localStorage.setItem("rangeRat_profile", JSON.stringify({
      firstName: data.first_name ?? "",
      lastName: data.last_name ?? "",
      handedness: data.handedness ?? undefined,
      createdDate: data.created_date ?? Date.now(),
    }));
  } catch {}
}

export async function saveHandicapSnapshot(
  handicap: number,
  stats?: { gir?: number; fairways?: number; putts?: number; upAndDowns?: number },
  recordedAt?: string
): Promise<HandicapSnapshot | null> {
  const user = await getLocalUser();
  if (!user) return null;

  const row: Record<string, unknown> = {
    user_id: user.id,
    handicap,
    gir: stats?.gir ?? null,
    fairways: stats?.fairways ?? null,
    putts: stats?.putts ?? null,
    up_and_downs: stats?.upAndDowns ?? null,
  };
  if (recordedAt) row.recorded_at = recordedAt;

  // Try full insert with stats columns first
  const { data, error } = await supabase
    .from("handicap_history")
    .insert(row)
    .select("id, handicap, gir, fairways, putts, up_and_downs, recorded_at")
    .single();

  if (data) return { ...mapHistoryRow(data as HistoryRow), kind: "index" };

  // Fallback: stats columns may not exist yet, insert handicap only
  if (error) {
    const { data: fallback } = await supabase
      .from("handicap_history")
      .insert({ user_id: user.id, handicap })
      .select("id, handicap, recorded_at")
      .single();
    if (!fallback) return null;
    return { ...mapHistoryRow(fallback as HistoryRow), kind: "index" };
  }

  return null;
}

export async function deleteHandicapSnapshot(id: string): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;
  await supabase.from("handicap_history").delete().eq("id", id).eq("user_id", user.id);
}

type HistoryRow = {
  id: string; handicap: number | null; recorded_at: string;
  gir?: number | null; fairways?: number | null; putts?: number | null; up_and_downs?: number | null;
  kind?: string | null; round_type?: string | null; holes?: number | null;
  logged_at?: string | null;
};

function mapHistoryRow(r: HistoryRow): HandicapSnapshot {
  const hasStats = r.gir != null || r.fairways != null || r.putts != null || r.up_and_downs != null;
  const kind = r.kind === "round" || r.kind === "index" ? r.kind : hasStats ? "round" : "index";
  return {
    id: r.id,
    kind,
    roundType: kind === "round" ? (r.round_type === "sim" ? "sim" : "course") : undefined,
    holes: r.holes === 9 || r.holes === 18 ? r.holes : undefined,
    handicap: r.handicap ?? undefined,
    gir: r.gir ?? undefined,
    fairways: r.fairways ?? undefined,
    putts: r.putts ?? undefined,
    upAndDowns: r.up_and_downs ?? undefined,
    recordedAt: r.recorded_at,
    loggedAt: r.logged_at ?? undefined,
  };
}

/** Save a round played. Needs supabase-migration-rounds.sql; returns null on failure. */
export async function saveRound(round: {
  roundType: RoundType;
  holes: 9 | 18;
  gir?: number; fairways?: number; putts?: number; upAndDowns?: number;
  recordedAt: string;
}): Promise<HandicapSnapshot | null> {
  const user = await getLocalUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("handicap_history")
    .insert({
      user_id: user.id,
      kind: "round",
      round_type: round.roundType,
      holes: round.holes,
      handicap: null,
      gir: round.gir ?? null,
      fairways: round.fairways ?? null,
      // Sim putting is often conceded, so sim rounds never store putts
      putts: round.roundType === "sim" ? null : round.putts ?? null,
      up_and_downs: round.upAndDowns ?? null,
      recorded_at: round.recordedAt,
    })
    .select("id, handicap, gir, fairways, putts, up_and_downs, recorded_at, kind, round_type, holes")
    .single();
  if (error || !data) return null;
  return mapHistoryRow(data as HistoryRow);
}

export async function fetchHandicapHistory(): Promise<HandicapSnapshot[]> {
  const user = await getLocalUser();
  if (!user) return [];

  // With when each row was saved (supabase-migration-round-logged-at.sql)
  const { data: withLogged } = await supabase
    .from("handicap_history")
    .select("id, handicap, gir, fairways, putts, up_and_downs, recorded_at, kind, round_type, holes, logged_at")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: true });
  if (withLogged) return (withLogged as HistoryRow[]).map(mapHistoryRow);

  // With the rounds columns (supabase-migration-rounds.sql)
  const { data: full } = await supabase
    .from("handicap_history")
    .select("id, handicap, gir, fairways, putts, up_and_downs, recorded_at, kind, round_type, holes")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: true });
  if (full) return (full as HistoryRow[]).map(mapHistoryRow);

  // Try with stats columns first
  const { data, error } = await supabase
    .from("handicap_history")
    .select("id, handicap, gir, fairways, putts, up_and_downs, recorded_at")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: true });

  if (data) return (data as HistoryRow[]).map(mapHistoryRow);

  // Fallback: stats columns may not exist yet
  if (error) {
    const { data: basic } = await supabase
      .from("handicap_history")
      .select("id, handicap, recorded_at")
      .eq("user_id", user.id)
      .order("recorded_at", { ascending: true });
    if (!basic) return [];
    return (basic as HistoryRow[]).map(mapHistoryRow);
  }

  return [];
}

// App emails (weekly recap and practice nudge). Returns null when the
// emails migration hasn't run, so the Profile switch can stay hidden.
export async function fetchEmailsEnabled(): Promise<boolean | null> {
  const user = await getLocalUser();
  if (!user) return null;
  const { data, error } = await supabase.from("profiles").select("emails_enabled").eq("id", user.id).maybeSingle();
  if (error || !data) return null;
  return data.emails_enabled !== false;
}

export async function saveEmailsEnabled(enabled: boolean): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("No active session");
  const { error } = await supabase.from("profiles").update({ emails_enabled: enabled }).eq("id", user.id);
  if (error) throw new Error(error.message);
}

export async function saveTheme(theme: "light" | "dark"): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;
  await supabase.from("profiles").update({ theme }).eq("id", user.id);
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export async function fetchSessions(): Promise<SavedSession[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("user_id", user.id)
    .order("completed_at", { ascending: false });

  // Surface real query failures so callers can show an error state instead of
  // silently rendering zero stats to a user who has real history.
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    completedAt: r.completed_at,
    filters: { goal: r.goal, bucket: r.bucket, time: r.time_minutes },
    totalBalls: r.total_balls,
    drillCount: r.drill_count,
    area: (r.area as PracticeArea) ?? "range",
    makes: r.makes ?? undefined,
    attempts: r.attempts ?? undefined,
    practiceAreas: Array.isArray(r.practice_areas) ? r.practice_areas : undefined,
    blockScores: parseSavedScores(r.block_scores),
  }));
}

// Home only needs dates, ball counts and areas for this week and the streak,
// so it skips the heavy columns (block_scores holds every scored ball).
// Falls back to the full read if a column is ever missing.
export async function fetchSessionsLight(): Promise<SavedSession[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("sessions")
    .select("id, completed_at, goal, bucket, time_minutes, total_balls, drill_count, area, makes, attempts")
    .eq("user_id", user.id)
    .order("completed_at", { ascending: false });

  if (error) return fetchSessions();

  return (data ?? []).map((r) => ({
    id: r.id,
    completedAt: r.completed_at,
    filters: { goal: r.goal, bucket: r.bucket, time: r.time_minutes },
    totalBalls: r.total_balls,
    drillCount: r.drill_count,
    area: (r.area as PracticeArea) ?? "range",
    makes: r.makes ?? undefined,
    attempts: r.attempts ?? undefined,
  }));
}

export async function saveSession(session: SavedSession): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  const row = {
    id: session.id,
    user_id: user.id,
    completed_at: session.completedAt,
    goal: session.filters.goal,
    bucket: session.filters.bucket,
    time_minutes: session.filters.time,
    total_balls: session.totalBalls,
    drill_count: session.drillCount,
  };

  // Try with the area/makes/attempts columns first; fall back without them
  // if the migration hasn't run yet (same pattern as the handicap-history
  // stats columns). practice_areas has its own migration, so it is dropped
  // first on its own before falling back further.
  const withArea = {
    ...row,
    area: session.area ?? "range",
    ...(session.makes !== undefined ? { makes: session.makes } : {}),
    ...(session.attempts !== undefined ? { attempts: session.attempts } : {}),
  };
  // Scored blocks have their own migration too. Until it runs, the session
  // still saves without its scores.
  if (session.blockScores?.blocks.length || session.blockScores?.shortBalls) {
    const { error: scoresError } = await supabase.from("sessions").upsert({
      ...withArea,
      ...(session.practiceAreas?.length ? { practice_areas: session.practiceAreas } : {}),
      block_scores: session.blockScores,
    });
    if (!scoresError) return;
  }
  if (session.practiceAreas?.length) {
    const { error: areasError } = await supabase.from("sessions").upsert({ ...withArea, practice_areas: session.practiceAreas });
    if (!areasError) return;
  }
  const { error } = await supabase.from("sessions").upsert(withArea);
  if (!error) return;

  const { error: fallbackError } = await supabase.from("sessions").upsert(row);
  if (fallbackError) throw new Error(fallbackError.message);
}

// ─── Bag ──────────────────────────────────────────────────────────────────────

export async function fetchBag(): Promise<Club[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data } = await supabase
    .from("bag")
    .select("*")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    brand: r.brand ?? undefined,
    model: r.model ?? undefined,
    parentSetId: r.parent_set_id ?? undefined,
    ironNumber: r.iron_number ?? undefined,
    sortOrder: r.sort_order,
  }));
}

// The bag minus iron-set header rows, which group irons for display but aren't
// clubs you can hit. Use this anywhere clubs are picked for practice.
export async function fetchPlayableBag(): Promise<Club[]> {
  const bag = await fetchBag();
  return bag.filter(c => c.type !== "iron-set");
}

export async function saveBag(clubs: Club[]): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  // Upsert first, prune second: if the write fails we keep the old bag
  // instead of having deleted it and lost the user's clubs.
  if (clubs.length > 0) {
    const { error } = await supabase.from("bag").upsert(
      clubs.map((c, i) => ({
        id: c.id,
        user_id: user.id,
        name: c.name,
        type: c.type,
        brand: c.brand ?? null,
        model: c.model ?? null,
        parent_set_id: c.parentSetId ?? null,
        iron_number: c.ironNumber ?? null,
        sort_order: i,
      }))
    );
    if (error) throw new Error(error.message);
  }

  // Remove clubs no longer in the bag
  const clubIds = clubs.map(c => c.id);
  const prune = supabase.from("bag").delete().eq("user_id", user.id);
  const { error: pruneError } = clubIds.length > 0
    ? await prune.not("id", "in", `(${clubIds.join(",")})`)
    : await prune;
  if (pruneError) throw new Error(pruneError.message);
}

// ─── Yardages ─────────────────────────────────────────────────────────────────

export async function fetchYardages(): Promise<YardageMap> {
  const user = await getLocalUser();
  if (!user) return {};

  const { data } = await supabase
    .from("yardages")
    .select("*")
    .eq("user_id", user.id);

  const map: YardageMap = {};
  for (const r of data ?? []) {
    map[r.club_id] = {
      halfSwing: r.half_swing ?? null,
      threeQuarterSwing: r.three_quarter_swing ?? null,
      fullSwing: r.full_swing ?? null,
    };
  }
  return map;
}

export async function saveYardage(
  clubId: string,
  yardages: SwingYardages
): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  const { error } = await supabase.from("yardages").upsert({
    user_id: user.id,
    club_id: clubId,
    half_swing: yardages.halfSwing,
    three_quarter_swing: yardages.threeQuarterSwing,
    full_swing: yardages.fullSwing,
  });
  if (error) throw new Error(error.message);
}

// ─── Favorites ────────────────────────────────────────────────────────────────

export async function fetchFavorites(): Promise<Favorite[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data } = await supabase
    .from("favorites")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    sessionInput: (r.session_input as GenerateInput) ?? null,
    session: r.session as SessionDrill[],
    createdAt: r.created_at,
  }));
}

export async function insertCustomSession(fav: Favorite): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;
  const { error } = await supabase.from("favorites").insert({
    id: fav.id,
    user_id: user.id,
    name: fav.name,
    session_input: null,
    session: fav.session,
    created_at: fav.createdAt,
  });
  if (error) throw new Error(error.message);
}

export async function insertFavorite(fav: Favorite): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  const { error } = await supabase.from("favorites").insert({
    id: fav.id,
    user_id: user.id,
    name: fav.name,
    session_input: fav.sessionInput,
    session: fav.session,
    created_at: fav.createdAt,
  });
  if (error) throw new Error(error.message);
}

// Rename a saved session. Only the name changes, so its runs, Last and Best
// stay as they are. Throws if nothing was updated.
export async function updateFavoriteName(id: string, name: string): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("Not signed in");
  const { data, error } = await supabase
    .from("favorites")
    .update({ name })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error("Session not found");
}

// Replace a custom session's blocks after an edit. The row takes a new id, so
// runs saved under the old id stay in history (calendar, streak, balls) but no
// longer count for this session's Last and Best. Throws if nothing was updated.
export async function replaceFavorite(oldId: string, newId: string, name: string, session: SessionDrill[]): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("Not signed in");
  const { data, error } = await supabase
    .from("favorites")
    .update({ id: newId, name, session })
    .eq("id", oldId)
    .eq("user_id", user.id)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error("Session not found");
}

export async function removeFavorite(id: string): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  const { error } = await supabase.from("favorites").delete().eq("id", id).eq("user_id", user.id);
  if (error) throw new Error(error.message);
}

// ─── Shared sessions ──────────────────────────────────────────────────────────

export interface SharedSessionRow {
  senderName: string;
  name: string;
  blocks: unknown;
}

// Throws if signed out or the insert fails (e.g. the migration hasn't run).
export async function insertSharedSession(code: string, senderName: string, name: string, blocks: unknown[]): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase.from("shared_sessions").insert({
    code,
    user_id: user.id,
    sender_name: senderName,
    name,
    blocks,
  });
  if (error) throw new Error(error.message);
}

// Works logged out. Returns null for an unknown code; throws on a failed call.
export async function fetchSharedSession(code: string): Promise<SharedSessionRow | null> {
  const { data, error } = await supabase.rpc("get_shared_session", { share_code: code });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  return { senderName: row.sender_name ?? "", name: row.name ?? "", blocks: row.blocks };
}

// ─── Combine ──────────────────────────────────────────────────────────────────

// Throws if the query fails (e.g. the combine_attempts migration hasn't run),
// so callers can keep using the local copy.
export async function fetchCombineAttempts(): Promise<CombineAttempt[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("combine_attempts")
    .select("*")
    .eq("user_id", user.id)
    .order("completed_at", { ascending: true });
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    completedAt: r.completed_at,
    shots: r.shots,
    categoryScores: r.category_scores,
    overallScore: r.overall_score,
  }));
}

export async function insertCombineAttempts(attempts: CombineAttempt[]): Promise<void> {
  const user = await getLocalUser();
  if (!user || attempts.length === 0) return;

  const { error } = await supabase.from("combine_attempts").upsert(
    attempts.map((a) => ({
      id: a.id,
      user_id: user.id,
      completed_at: a.completedAt,
      shots: a.shots,
      category_scores: a.categoryScores,
      overall_score: a.overallScore,
    }))
  );
  if (error) throw new Error(error.message);
}

// ─── Consistency tests ────────────────────────────────────────────────────────

// Throws if the query fails (e.g. the test_attempts migration hasn't run),
// so callers can keep using the local copy.
export async function fetchTestAttempts(): Promise<TestAttempt[]> {
  const user = await getLocalUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("test_attempts")
    .select("*")
    .eq("user_id", user.id)
    // Tests golfers build themselves are stored here too, as custom:<id>
    .not("test_id", "like", "custom:%")
    .order("completed_at", { ascending: true });
  if (error) throw new Error(error.message);

  return (data ?? []).map((r) => ({
    id: r.id,
    completedAt: r.completed_at,
    testId: r.test_id,
    club: r.club,
    clubType: r.club_type,
    target: r.target_yards ?? null,
    step: r.step_yards ?? undefined,
    window: r.window_yards,
    monitor: !!r.monitor,
    shots: r.shots,
    hits: r.hits,
    total: r.total,
    balls: r.total, // test length is the ball count
  }));
}

export async function insertTestAttempts(attempts: TestAttempt[]): Promise<void> {
  const user = await getLocalUser();
  if (!user || attempts.length === 0) return;

  const { error } = await supabase.from("test_attempts").upsert(
    attempts.map((a) => ({
      id: a.id,
      user_id: user.id,
      completed_at: a.completedAt,
      test_id: a.testId,
      club: a.club,
      club_type: a.clubType,
      target_yards: a.target,
      step_yards: a.step ?? null,
      window_yards: a.window,
      monitor: a.monitor,
      shots: a.shots,
      hits: a.hits,
      total: a.total,
    }))
  );
  if (error) throw new Error(error.message);
}

// ─── Custom tests (Build a test) ──────────────────────────────────────────────

// Test definitions live in custom_tests (supabase-migration-custom-tests.sql).
export async function fetchCustomTests(): Promise<CustomTest[]> {
  const user = await getLocalUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("custom_tests")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    blocks: Array.isArray(r.blocks) ? (r.blocks as SessionDrill[]) : [],
    createdAt: r.created_at,
    ...(r.shared_by ? { sharedBy: r.shared_by } : {}),
  }));
}

export async function upsertCustomTest(t: CustomTest): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase.from("custom_tests").upsert({
    id: t.id,
    user_id: user.id,
    name: t.name,
    blocks: t.blocks,
    created_at: t.createdAt,
    shared_by: t.sharedBy ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function deleteCustomTest(id: string): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;
  const { error } = await supabase.from("custom_tests").delete().eq("user_id", user.id).eq("id", id);
  if (error) throw new Error(error.message);
}

// Results share the test_attempts table: test_id is custom:<test id>, club
// holds the test name, shots holds each block's result.
export async function fetchCustomTestAttempts(): Promise<CustomTestAttempt[]> {
  const user = await getLocalUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("test_attempts")
    .select("*")
    .eq("user_id", user.id)
    .like("test_id", "custom:%")
    .order("completed_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((r) => {
    const blocks = parseSavedScores({ blocks: r.shots })?.blocks;
    if (!blocks) return [];
    return [{
      id: r.id,
      testId: String(r.test_id).slice("custom:".length),
      name: r.club,
      completedAt: r.completed_at,
      blocks,
      hits: r.hits,
      total: r.total,
    }];
  });
}

export async function insertCustomTestAttempts(attempts: CustomTestAttempt[]): Promise<void> {
  const user = await getLocalUser();
  if (!user || attempts.length === 0) return;
  const { error } = await supabase.from("test_attempts").upsert(
    attempts.map((a) => ({
      id: a.id,
      user_id: user.id,
      completed_at: a.completedAt,
      test_id: `custom:${a.testId}`,
      club: a.name.slice(0, 80),
      club_type: "custom",
      target_yards: null,
      step_yards: null,
      window_yards: 0,
      monitor: false,
      shots: a.blocks,
      hits: a.hits,
      total: a.total,
    })),
  );
  if (error) throw new Error(error.message);
}

// ─── Migration, copy localStorage data to Supabase on first login ────────────

export async function migrateFromLocalStorage(): Promise<void> {
  const user = await getLocalUser();
  if (!user) return;

  const migrationKey = `range-rat:migrated:${user.id}`;
  if (localStorage.getItem(migrationKey)) return;

  try {
    // Profile
    const rawProfile = localStorage.getItem("rangeRat_profile");
    if (rawProfile) {
      const p = JSON.parse(rawProfile);
      await saveProfile({
        firstName: p.firstName ?? p.name ?? "",
        lastName: p.lastName ?? "",
        handedness: p.handedness,
        createdDate: p.createdDate ?? Date.now(),
      });
    }

    // Sessions
    const rawSessions = localStorage.getItem("range-rat:sessions");
    if (rawSessions) {
      const sessions = JSON.parse(rawSessions) as SavedSession[];
      for (const s of sessions) await saveSession(s);
    }

    // Bag
    const rawBag = localStorage.getItem("rangeRat_bag");
    if (rawBag) {
      const clubs = JSON.parse(rawBag) as Club[];
      await saveBag(clubs);
    }

    // Yardages
    const rawYardages = localStorage.getItem("rangeRat_yardages");
    if (rawYardages) {
      const yardages = JSON.parse(rawYardages) as YardageMap;
      for (const [clubId, y] of Object.entries(yardages)) {
        await saveYardage(clubId, y);
      }
    }

    // Favorites
    const rawFavs = localStorage.getItem("range-rat:favorites");
    if (rawFavs) {
      const favs = JSON.parse(rawFavs) as Favorite[];
      for (const f of favs) await insertFavorite(f);
    }
  } catch (e) {
    console.warn("Migration error:", e);
  }

  localStorage.setItem(migrationKey, "1");
}

// ─── Dial in yardages ─────────────────────────────────────────────────────────

// Each finished Dial in (one club, one swing) is kept in yardage_dial_ins
// (supabase-migration-dial-in.sql), so Pro can see a club's number over time.
export interface DialInRow {
  id: string;
  clubId: string;
  clubName: string;
  swing: "full" | "threeQuarter" | "half";
  carry: number;
  shots: number[];
  dropped: number[]; // indexes of shots left out of the average
  createdAt: string;
}

export async function fetchDialIns(): Promise<DialInRow[]> {
  const user = await getLocalUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("yardage_dial_ins")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    clubId: r.club_id,
    clubName: r.club_name,
    swing: r.swing,
    carry: r.carry,
    shots: Array.isArray(r.shots) ? r.shots : [],
    dropped: Array.isArray(r.dropped) ? r.dropped : [],
    createdAt: r.created_at,
  }));
}

export async function insertDialIn(d: DialInRow): Promise<void> {
  const user = await getLocalUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase.from("yardage_dial_ins").upsert({
    id: d.id,
    user_id: user.id,
    club_id: d.clubId,
    club_name: d.clubName,
    swing: d.swing,
    carry: d.carry,
    shots: d.shots,
    dropped: d.dropped,
    created_at: d.createdAt,
  });
  if (error) throw new Error(error.message);
}
