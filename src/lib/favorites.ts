import { toast } from "sonner";
import type { GenerateInput, SessionDrill } from "./drills";
import { fetchFavorites, insertFavorite, insertCustomSession, removeFavorite, replaceFavorite, updateFavoriteName } from "./db";
import { loadUsual, saveUsual } from "./usual";
import { supabase } from "./supabase";

export const FAVORITES_KEY = "range-rat:favorites";
export const FREE_LIMIT = 1;
// Custom sessions (My Sessions builder) a free account can keep. Pro is unlimited.
export const FREE_CUSTOM_LIMIT = 1;

export interface Favorite {
  id: string;
  name: string;
  sessionInput: GenerateInput | null;
  session: SessionDrill[];
  createdAt: number;
}

export { fetchFavorites as loadFavoritesAsync };

export function saveFavorite(name: string, sessionInput: GenerateInput, session: SessionDrill[]): Favorite {
  const fav: Favorite = {
    id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    sessionInput,
    session,
    createdAt: Date.now(),
  };
  insertFavorite(fav).catch(() => toast.error("Couldn't save favorite. Check your connection and try again."));
  return fav;
}

export function saveCustomSession(name: string, drills: SessionDrill[]): Favorite {
  const fav: Favorite = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    sessionInput: null,
    session: drills,
    createdAt: Date.now(),
  };
  insertCustomSession(fav).catch(() => toast.error("Couldn't save session. Check your connection and try again."));
  return fav;
}

// Same as saveCustomSession, but waits for the save and throws if it fails,
// so the builder can stay open and keep the user's work.
export async function saveCustomSessionAsync(name: string, drills: SessionDrill[]): Promise<Favorite> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Not signed in");
  const fav: Favorite = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    sessionInput: null,
    session: drills,
    createdAt: Date.now(),
  };
  await insertCustomSession(fav);
  return fav;
}

function newCustomId() {
  return `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// Keep "Your usual" on this phone pointing at the right session after a
// rename or a replace.
function followUsual(oldId: string, id: string, name: string) {
  const u = loadUsual();
  if (u?.kind === "favorite" && u.id === oldId) saveUsual({ kind: "favorite", id, label: name });
}

// Rename only. Stats, Last and Best don't change. Throws if the save fails.
export async function renameFavoriteAsync(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) throw new Error("Name is blank");
  await updateFavoriteName(id, clean);
  followUsual(id, id, clean);
}

// Replace an edited custom session in place. It gets a new id, so past runs
// stay saved under the old one and Last and Best start over from this edit.
// Shared links and library entries hold their own copy and don't change.
export async function replaceCustomSessionAsync(old: Favorite, name: string, drills: SessionDrill[]): Promise<Favorite> {
  const fav: Favorite = { ...old, id: newCustomId(), name: name.trim(), session: drills };
  await replaceFavorite(old.id, fav.id, fav.name, drills);
  followUsual(old.id, fav.id, fav.name);
  return fav;
}

export function deleteFavorite(id: string) {
  removeFavorite(id).catch(() => toast.error("Couldn't delete favorite. Check your connection and try again."));
}

export function isAtFreeLimit(favorites: Favorite[]): boolean {
  return favorites.filter((f) => f.sessionInput !== null).length >= FREE_LIMIT;
}

export function isAtCustomFreeLimit(favorites: Favorite[]): boolean {
  return favorites.filter((f) => f.sessionInput === null).length >= FREE_CUSTOM_LIMIT;
}

/** Generate a default name for a session based on its config and today's date */
export function defaultFavoriteName(sessionInput: GenerateInput): string {
  const groupLabel =
    sessionInput.clubGroups[0] === "full-bag"
      ? "Full Bag"
      : sessionInput.clubGroups.length === 1
      ? capitalize(sessionInput.clubGroups[0].replace(/-/g, " "))
      : "Mixed";
  const date = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return `${groupLabel} Session · ${date}`;
}

function capitalize(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}
