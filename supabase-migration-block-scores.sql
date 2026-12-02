-- Custom sessions: scored blocks. Saves each scored block's result with the
-- finished session so My Sessions can show the last and best result.
-- Shape: { "source": "<favorite id>", "blocks": [{ "club", "cue", "target",
-- "hits", "misses", "need", "balls" }] }
-- Nullable so existing rows stay valid. Until this runs, sessions still save
-- (without their scores). sessions already has its grants, and account
-- deletion already removes sessions rows, so no new grant is needed.
-- Run in the Supabase SQL Editor.

alter table public.sessions
  add column if not exists block_scores jsonb;
