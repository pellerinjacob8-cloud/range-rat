import type { SessionDrill } from "./drills";

// A session built block by block and started without saving it (free accounts
// that already keep their one saved session). The builder puts it here and
// opens /practice?once=1, which picks it up and starts it. Only in memory:
// once started, the active run is what's stored on the phone.
export interface UnsavedRun {
  name: string;
  drills: SessionDrill[];
  goal?: string;   // usage event details, when a quiz built it
  bucket?: string;
  guided?: boolean; // open in Guided this once, whatever was used last
}

let pending: UnsavedRun | null = null;

export function putUnsavedRun(run: UnsavedRun): void {
  pending = run;
}

export function takeUnsavedRun(): UnsavedRun | null {
  const run = pending;
  pending = null;
  return run;
}

// Practice resumes whatever is in progress, which would drop the unsaved
// blocks, so the builder checks this before leaving.
export function practiceInProgress(): boolean {
  try {
    const parsed = JSON.parse(localStorage.getItem("range-rat:active-session") ?? "null");
    return !!parsed?.run?.blocks?.length || !!parsed?.puttingRunner || (Array.isArray(parsed?.session) && parsed.session.length > 0);
  } catch { return false; }
}

// A session from the Driving Range quiz opened in the builder (Edit on its
// result card, /custom-session?draft=1). Also only in memory.
let draft: UnsavedRun | null = null;

export function putBuilderDraft(run: UnsavedRun): void {
  draft = run;
}

export function builderDraft(): UnsavedRun | null {
  return draft;
}
