-- Dial in yardages history migration
-- Run in Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys. The stock number itself is
-- saved to the existing yardages table either way; this table keeps every
-- dial in so Pro can see how each club's number changes over time. Until it
-- exists, dial ins stay in the browser and upload on the next visit.

create table if not exists yardage_dial_ins (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  club_id text not null,
  club_name text not null,
  swing text not null check (swing in ('full', 'threeQuarter', 'half')),
  carry integer not null check (carry between 1 and 400),
  shots jsonb not null,
  dropped jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table yardage_dial_ins enable row level security;

drop policy if exists "Users read own dial ins" on yardage_dial_ins;
create policy "Users read own dial ins" on yardage_dial_ins
  for select using (auth.uid() = user_id);

drop policy if exists "Users insert own dial ins" on yardage_dial_ins;
create policy "Users insert own dial ins" on yardage_dial_ins
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own dial ins" on yardage_dial_ins;
create policy "Users update own dial ins" on yardage_dial_ins
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own dial ins" on yardage_dial_ins;
create policy "Users delete own dial ins" on yardage_dial_ins
  for delete using (auth.uid() = user_id);

-- This project doesn't grant table access automatically to tables made in the
-- SQL Editor, so grant it here. RLS above still limits signed-in users to their
-- own rows. service_role is used by api/delete-account.ts to clear this table.
grant select, insert, update, delete on yardage_dial_ins to authenticated;
grant select, insert, update, delete on yardage_dial_ins to service_role;
