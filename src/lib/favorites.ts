import { toast } from "sonner";
import type { GenerateInput, SessionDrill } from "./drills";
import { fetchFavorites, insertCustomSession, removeFavorite, replaceFavorite, updateFavoriteName } from "./db";
import { supabase } from "./supabase";

export const FAVORITES_KEY = "range-rat:favorites";
// Favorites (saved sessions) a free account can keep, in total. Pro is unlimited.
export const FREE_LIMIT = 1;

export interface Favorite {
  id: string;
  name: string;
  sessionInput: GenerateInput | null;
  session: SessionDrill[];
  createdAt: number;
}

export { fetchFavorites as loadFavoritesAsync };

// Waits for the save and throws if it fails, so a screen can stay open and
// keep the golfer's work. `id` puts back a session that was a favorite before,
// so its Last and Best carry on.
export async function saveCustomSessionAsync(name: string, drills: SessionDrill[], id = newCustomId()): Promise<Favorite> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Not signed in");
  const fav: Favorite = {
    id,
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

// Rename only. Stats, Last and Best don't change. Throws if the save fails.
export async function renameFavoriteAsync(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) throw new Error("Name is blank");
  await updateFavoriteName(id, clean);
}

// Replace an edited custom session in place. It gets a new id, so past runs
// stay saved under the old one and Last and Best start over from this edit.
// Shared links and library entries hold their own copy and don't change.
export async function replaceCustomSessionAsync(old: Favorite, name: string, drills: SessionDrill[]): Promise<Favorite> {
  const fav: Favorite = { ...old, id: newCustomId(), name: name.trim(), session: drills };
  await replaceFavorite(old.id, fav.id, fav.name, drills);
  return fav;
}

// True when it's gone. A failure shows its own message.
export function deleteFavorite(id: string): Promise<boolean> {
  return removeFavorite(id).then(() => true, () => {
    toast.error("Couldn't remove the session. Check your connection and try again.");
    return false;
  });
}

// Undo for a star that was just taken off: the same session, exactly as it was.
export function restoreFavorite(fav: Favorite): Promise<void> {
  return insertCustomSession(fav);
}

export function isAtFreeLimit(favorites: Favorite[]): boolean {
  return favorites.length >= FREE_LIMIT;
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
