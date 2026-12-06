import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LibraryForm } from "@/components/library/LibraryForm";
import { shortTag } from "@/lib/shortGame";
import {
  fetchLibrary,
  levelLabel,
  removeLibraryEntry,
  skillLabel,
  updateLibraryEntry,
  useIsAdmin,
  type LibraryEntry,
} from "@/lib/library";

// Hidden session library (v1). Only admin accounts see it; the database
// returns nothing to anyone else. Built as its own page so it can move into
// a future Home or Practice section without changes.
export const Route = createFileRoute("/library")({
  head: () => ({ meta: [{ title: "Range Rat: Library" }] }),
  component: LibraryPage,
});

function LibraryPage() {
  const admin = useIsAdmin();

  if (admin === null) {
    return <AppShell showBack><p className="pt-10 text-center text-[14px] text-muted-foreground">Loading...</p></AppShell>;
  }
  if (!admin) {
    return (
      <AppShell showBack>
        <div className="pt-16 text-center">
          <p className="text-[15px] font-semibold">This page isn't available.</p>
          <Link to="/" className="mt-3 inline-block text-[14px] font-semibold text-primary">Back to Home</Link>
        </div>
      </AppShell>
    );
  }
  return <LibraryList />;
}

function LibraryList() {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<LibraryEntry | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = () => fetchLibrary().then((e) => { setEntries(e); setFailed(false); }).catch(() => setFailed(true));
  useEffect(() => { load(); }, []);

  const remove = async (id: string) => {
    try {
      await removeLibraryEntry(id);
      setEntries((list) => list?.filter((e) => e.id !== id) ?? null);
      toast.success("Removed from the library.");
    } catch {
      toast.error("Couldn't remove it. Check your connection and try again.");
    }
    setConfirmRemove(null);
  };

  return (
    <AppShell showBack>
      <div className="pb-10">
        <p className="pt-2 text-[13px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Only you can see this</p>
        <h1 className="mt-1 font-display text-[34px] leading-none">Library</h1>
        <p className="mt-2 text-[14px] text-muted-foreground">
          Save sessions here from My Sessions on the Practice tab.
        </p>

        {failed && (
          <p className="mt-6 text-[14px] text-destructive">Couldn't load the library. Check your connection and try again.</p>
        )}
        {entries === null && !failed && <p className="mt-6 text-[14px] text-muted-foreground">Loading...</p>}
        {entries?.length === 0 && (
          <p className="mt-6 text-[14px] text-muted-foreground">Nothing saved yet.</p>
        )}

        <div className="mt-5 space-y-3">
          {entries?.map((e) => (
            <div key={e.id} className="rounded-2xl border border-border bg-card px-4 py-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{e.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {levelLabel(e.level)} · {e.totalBalls} balls · {e.blocks.length} block{e.blocks.length !== 1 ? "s" : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {e.skills.map((s) => (
                      <span key={s} className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        {skillLabel(s)}
                      </span>
                    ))}
                  </div>
                  {e.description && <p className="mt-2 text-[13.5px] leading-snug text-foreground">{e.description}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {confirmRemove === e.id ? (
                    <>
                      <button type="button" onClick={() => remove(e.id)} className="rounded-full bg-destructive px-3 py-1 text-xs font-bold text-white active:opacity-80">
                        Remove
                      </button>
                      <button type="button" onClick={() => setConfirmRemove(null)} className="rounded-full border border-border px-3 py-1 text-xs font-bold text-muted-foreground active:bg-muted">
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setEditing(e)} aria-label="Edit tags" className="rounded-full p-2 text-muted-foreground active:text-primary">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setConfirmRemove(e.id)} aria-label="Remove from library" className="rounded-full p-2 text-muted-foreground active:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpenId(openId === e.id ? null : e.id)}
                className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-primary"
              >
                {openId === e.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {openId === e.id ? "Hide blocks" : "Show blocks"}
              </button>
              {openId === e.id && (
                <ol className="mt-2 space-y-1.5">
                  {e.blocks.map((b, i) => (
                    <li key={b.id ?? i} className="text-[13px] leading-snug">
                      <span className="font-semibold">{b.short ? `${b.short.kind === "putt" ? "Putt" : b.club} · ${shortTag(b.short)}` : b.club}</span>
                      <span className="text-muted-foreground"> · {b.balls} balls</span>
                      {b.drillName && <span className="block text-muted-foreground">{b.drillName}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      </div>

      {editing && (
        <LibraryForm
          open
          title="Edit library session"
          initial={{ name: editing.name, description: editing.description, skills: editing.skills, level: editing.level }}
          balls={editing.totalBalls}
          saveLabel="Save changes"
          onClose={() => setEditing(null)}
          onSave={async (fields) => {
            try {
              await updateLibraryEntry(editing.id, fields);
              setEntries((list) => list?.map((x) => (x.id === editing.id ? { ...x, ...fields, description: fields.description.trim() } : x)) ?? null);
              setEditing(null);
              toast.success("Library session updated.");
            } catch {
              toast.error("Couldn't save changes. Check your connection and try again.");
            }
          }}
        />
      )}
    </AppShell>
  );
}
