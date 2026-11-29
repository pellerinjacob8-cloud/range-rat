-- Consistency tests history migration
-- Run in Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys; until this table exists the
-- app keeps test results in the browser only, then uploads them on the next
-- visit to the Tests screen.

create table if not exists test_attempts (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  completed_at timestamptz not null,
  test_id text not null,
  club text not null,
  club_type text not null,
  target_yards integer,
  step_yards integer,
  window_yards integer not null,
  monitor boolean not null default false,
  shots jsonb not null,
  hits integer not null,
  total integer not null,
  primary key (user_id, id)
);

alter table test_attempts enable row level security;

drop policy if exists "Users read own test attempts" on test_attempts;
create policy "Users read own test attempts" on test_attempts
  for select using (auth.uid() = user_id);

drop policy if exists "Users insert own test attempts" on test_attempts;
create policy "Users insert own test attempts" on test_attempts
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own test attempts" on test_attempts;
create policy "Users update own test attempts" on test_attempts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own test attempts" on test_attempts;
create policy "Users delete own test attempts" on test_attempts
  for delete using (auth.uid() = user_id);

-- This project doesn't grant table access automatically to tables made in the
-- SQL Editor, so grant it here. RLS above still limits signed-in users to their
-- own rows. service_role is used by api/delete-account.ts to clear this table.
grant select, insert, update, delete on test_attempts to authenticated;
grant select, insert, update, delete on test_attempts to service_role;
