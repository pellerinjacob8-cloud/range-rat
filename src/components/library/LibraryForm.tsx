import { useState } from "react";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  LIBRARY_LEVELS,
  LIBRARY_SKILLS,
  MAX_LIBRARY_DESCRIPTION,
  type LibraryFields,
  type LibrarySkill,
} from "@/lib/library";

// Tags and description for a library entry. Used to save a session to the
// library and to edit an entry on the library page.
export function LibraryForm({
  open,
  title,
  initial,
  balls,
  saveLabel,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  initial: LibraryFields;
  balls: number;
  saveLabel: string;
  onClose: () => void;
  onSave: (fields: LibraryFields) => Promise<void>;
}) {
  const [fields, setFields] = useState<LibraryFields>(initial);
  const [saving, setSaving] = useState(false);
  const canSave = fields.name.trim().length > 0 && fields.skills.length > 0 && !saving;

  const toggleSkill = (s: LibrarySkill) =>
    setFields((f) => ({ ...f, skills: f.skills.includes(s) ? f.skills.filter((x) => x !== s) : [...f.skills, s] }));

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(fields);
    } finally {
      setSaving(false);
    }
  };

  const chip = (active: boolean) => cn(
    "inline-flex h-9 items-center gap-1 rounded-full border px-3 text-[13px] font-semibold transition-colors",
    active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground active:bg-muted",
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="mx-4 max-h-[90vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{title}</DialogTitle>
        </DialogHeader>

        <label className="block text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Name</label>
        <input
          value={fields.name}
          maxLength={80}
          onChange={(e) => setFields((f) => ({ ...f, name: e.target.value }))}
          className="-mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold outline-none focus:border-primary"
        />

        <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Skill (pick any)</p>
        <div className="-mt-2 flex flex-wrap gap-2">
          {LIBRARY_SKILLS.map((s) => {
            const active = fields.skills.includes(s.value);
            return (
              <button key={s.value} type="button" aria-pressed={active} onClick={() => toggleSkill(s.value)} className={chip(active)}>
                {active && <Check className="h-3.5 w-3.5" />}
                {s.label}
              </button>
            );
          })}
        </div>

        <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Level</p>
        <div className="-mt-2 flex flex-wrap gap-2">
          {LIBRARY_LEVELS.map((l) => (
            <button key={l.value} type="button" aria-pressed={fields.level === l.value} onClick={() => setFields((f) => ({ ...f, level: l.value }))} className={chip(fields.level === l.value)}>
              {l.label}
            </button>
          ))}
        </div>

        <p className="text-[13px] text-muted-foreground">Length: <span className="font-semibold text-foreground">{balls} balls</span></p>

        <label className="block text-[12px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Short description (optional)</label>
        <textarea
          value={fields.description}
          maxLength={MAX_LIBRARY_DESCRIPTION}
          rows={3}
          onChange={(e) => setFields((f) => ({ ...f, description: e.target.value }))}
          className="-mt-2 w-full resize-none rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary"
        />

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-border py-3 text-sm font-bold text-muted-foreground active:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="flex-1 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground disabled:opacity-40 active:opacity-90"
          >
            {saving ? "Saving..." : saveLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
