-- Rounds vs index updates (2026-12-02).
-- handicap_history now holds two kinds of rows:
--   kind = 'index': a Handicap Index update (Update index button, onboarding).
--   kind = 'round': a round played, on a course or a simulator, 9 or 18 holes,
--                   with optional stats and no handicap.
-- Existing rows with any stat become course rounds; rows with only a
-- handicap stay index updates. Run in the Supabase SQL Editor before
-- merging the app change.

alter table public.handicap_history
  alter column handicap drop not null;

alter table public.handicap_history
  add column if not exists kind text not null default 'index',
  add column if not exists round_type text,
  add column if not exists holes smallint;

alter table public.handicap_history
  drop constraint if exists handicap_history_kind_check,
  add constraint handicap_history_kind_check check (kind in ('index', 'round')),
  drop constraint if exists handicap_history_round_type_check,
  add constraint handicap_history_round_type_check check (round_type is null or round_type in ('course', 'sim')),
  drop constraint if exists handicap_history_holes_check,
  add constraint handicap_history_holes_check check (holes is null or holes in (9, 18)),
  drop constraint if exists handicap_history_index_has_handicap,
  add constraint handicap_history_index_has_handicap check (kind = 'round' or handicap is not null);

update public.handicap_history
  set kind = 'round', round_type = 'course'
  where kind = 'index'
    and (gir is not null or fairways is not null or putts is not null or up_and_downs is not null);

-- Same grants the app already relies on (kept here so this file stands alone).
grant select, insert, update, delete on public.handicap_history to authenticated;
grant select, insert, update, delete on public.handicap_history to service_role;
