import { useEffect, useState } from "react";
import type { SessionDrill } from "./drills";
import { supabase } from "./supabase";
import { useAuth } from "@/context/AuthContext";

// Session library v1: admin only. The database (supabase-migration-library.sql)
// enforces this with RLS; the app only hides the buttons and page.

export const LIBRARY_SKILLS = [
  { value: "wedges", label: "Wedges" },
  { value: "irons", label: "Irons" },
  { value: "driver", label: "Driver" },
  { value: "putting", label: "Putting" },
  { value: "short-game", label: "Chipping" },
  { value: "indoor", label: "Indoor / sim" },
] as const;
export type LibrarySkill = (typeof LIBRARY_SKILLS)[number]["value"];

export const LIBRARY_LEVELS = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
] as const;
export type LibraryLevel = (typeof LIBRARY_LEVELS)[number]["value"];

export const MAX_LIBRARY_DESCRIPTION = 280;

export interface LibraryEntry {
  id: string;
  name: string;
  description: string;
  blocks: SessionDrill[];
  skills: LibrarySkill[];
  level: LibraryLevel;
  totalBalls: number;
  status: "pending" | "approved" | "rejected";
  sourceId: string | null;
  createdAt: string;
}

export interface LibraryFields {
  name: string;
  description: string;
  skills: LibrarySkill[];
  level: LibraryLevel;
}

// Tags a session's putting and chipping blocks point to, filled in when it's saved.
export function suggestedSkills(blocks: SessionDrill[]): LibrarySkill[] {
  const out: LibrarySkill[] = [];
  if (blocks.some((b) => b.short?.kind === "putt")) out.push("putting");
  if (blocks.some((b) => b.short?.kind === "chip")) out.push("short-game");
  return out;
}

export function ballsIn(blocks: SessionDrill[]): number {
  return blocks.reduce((s, b) => s + (b.balls || 0), 0);
}

export function skillLabel(v: string): string {
  return LIBRARY_SKILLS.find((s) => s.value === v)?.label ?? v;
}

export function levelLabel(v: string): string {
  return LIBRARY_LEVELS.find((l) => l.value === v)?.label ?? v;
}

function cleanFields(f: LibraryFields) {
  const description = f.description.trim().slice(0, MAX_LIBRARY_DESCRIPTION);
  return {
    name: f.name.trim().slice(0, 80),
    description: description || null,
    skills: f.skills,
    level: f.level,
  };
}

// Cached for the visit so every My Sessions card doesn't ask again.
let adminCache: Promise<boolean> | null = null;
let adminCacheUser: string | null = null;

async function checkAdmin(): Promise<boolean> {
  // Before the migration runs the function doesn't exist: treat as not admin.
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}

/** True only for admin accounts. null while checking, false on any error. */
export function useIsAdmin(): boolean | null {
  const { user, loading } = useAuth();
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!user) { setAdmin(false); return; }
    if (!adminCache || adminCacheUser !== user.id) {
      adminCacheUser = user.id;
      adminCache = checkAdmin().catch(() => false);
    }
    let live = true;
    adminCache.then((v) => { if (live) setAdmin(v); });
    return () => { live = false; };
  }, [user, loading]);
  return admin;
}

export async function fetchLibrary(): Promise<LibraryEntry[]> {
  const { data, error } = await supabase
    .from("library_sessions")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    blocks: Array.isArray(r.blocks) ? r.blocks : [],
    skills: r.skills ?? [],
    level: r.level,
    totalBalls: r.total_balls ?? 0,
    status: r.status,
    sourceId: r.source_id ?? null,
    createdAt: r.created_at,
  }));
}

export async function addToLibrary(fields: LibraryFields, blocks: SessionDrill[], sourceId: string): Promise<void> {
  const { error } = await supabase.from("library_sessions").insert({
    ...cleanFields(fields),
    blocks,
    total_balls: ballsIn(blocks),
    source_id: sourceId,
  });
  if (error) throw new Error(error.message);
}

export async function updateLibraryEntry(id: string, fields: LibraryFields): Promise<void> {
  const { error } = await supabase
    .from("library_sessions")
    .update({ ...cleanFields(fields), updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function removeLibraryEntry(id: string): Promise<void> {
  const { error } = await supabase.from("library_sessions").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
