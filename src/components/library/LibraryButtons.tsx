import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { ChevronRight, Library, LibraryBig } from "lucide-react";
import type { Favorite } from "@/lib/favorites";
import { addToLibrary, ballsIn, fetchLibrary, suggestedSkills, useIsAdmin } from "@/lib/library";
import { LibraryForm } from "./LibraryForm";

// Admin-only library controls for My Sessions. Both render nothing for
// everyone else (and before supabase-migration-library.sql has run).

// Which My Sessions entries are already in the library, shared by every card.
let savedIds: Promise<Set<string>> | null = null;
function loadSavedIds(): Promise<Set<string>> {
  if (!savedIds) {
    savedIds = fetchLibrary()
      .then((list) => new Set(list.map((e) => e.sourceId).filter((x): x is string => !!x)))
      .catch(() => new Set<string>());
  }
  return savedIds;
}

export function LibraryLink() {
  const admin = useIsAdmin();
  if (!admin) return null;
  return (
    <Link
      to="/library"
      className="flex items-center gap-2.5 rounded-[14px] border border-border bg-card px-4 py-3 text-[14px] font-semibold active:bg-muted"
    >
      <LibraryBig className="h-4 w-4 text-primary" />
      <span className="flex-1">Open library</span>
      <span className="text-[12px] font-normal text-muted-foreground">Only you see this</span>
      <ChevronRight className="h-4 w-4 text-muted-foreground" />
    </Link>
  );
}

// Library save logic shared by the icon button and the session card menu.
// The form is returned as an element so it stays mounted after a menu closes.
export function useLibrarySave(fav: Favorite) {
  const admin = useIsAdmin();
  const [inLibrary, setInLibrary] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!admin) return;
    let live = true;
    loadSavedIds().then((ids) => { if (live) setInLibrary(ids.has(fav.id)); });
    return () => { live = false; };
  }, [admin, fav.id]);

  const start = () => {
    if (inLibrary) { toast("Already in your library. Edit it from the library page."); return; }
    setOpen(true);
  };

  const form = admin && open ? (
    <LibraryForm
      open
      title="Save to library"
      initial={{ name: fav.name, description: "", skills: suggestedSkills(fav.session), level: "intermediate" }}
      balls={ballsIn(fav.session)}
      saveLabel="Save to library"
      onClose={() => setOpen(false)}
      onSave={async (fields) => {
        try {
          await addToLibrary(fields, fav.session, fav.id);
          savedIds = null;
          setInLibrary(true);
          setOpen(false);
          toast.success("Saved to your library.");
        } catch {
          toast.error("Couldn't save to the library. Check your connection and try again.");
        }
      }}
    />
  ) : null;

  return { admin, inLibrary, start, form };
}

export function LibrarySaveButton({ fav }: { fav: Favorite }) {
  const { admin, inLibrary, start, form } = useLibrarySave(fav);
  if (!admin) return null;

  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label={inLibrary ? "In library" : "Save to library"}
        className={inLibrary ? "rounded-full p-2 text-primary" : "rounded-full p-2 text-muted-foreground active:text-primary"}
      >
        <Library className="h-4 w-4" />
      </button>
      {form}
    </>
  );
}
