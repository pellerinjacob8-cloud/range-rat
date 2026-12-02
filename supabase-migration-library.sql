-- Session library v1 (admin only for now).
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys, and safe to run again.
-- Until it runs, the app hides every library button and page.

-- 1. Admins. Only Jacob's account for now. Nobody can add themselves:
--    there is no insert policy and app users only get select.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

drop policy if exists "Admins read own row" on public.admins;
create policy "Admins read own row" on public.admins
  for select using (auth.uid() = user_id);

insert into public.admins (user_id)
values ('64fcee83-1778-4eab-8a27-cb5cc6d3142c')
on conflict (user_id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 2. Library sessions. saved_by and status leave room for creators and
--    user submissions later (pending -> approved). For now only admins can
--    read or write anything here.
create table if not exists public.library_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 280),
  blocks jsonb not null check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) between 1 and 40),
  skills text[] not null default '{}'
    check (skills <@ array['wedges', 'irons', 'driver', 'putting', 'short-game', 'indoor']::text[]),
  level text not null check (level in ('beginner', 'intermediate', 'advanced')),
  total_balls integer not null check (total_balls between 0 and 1000),
  saved_by uuid references auth.users (id) on delete set null default auth.uid(),
  status text not null default 'approved' check (status in ('pending', 'approved', 'rejected')),
  source_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.library_sessions enable row level security;

drop policy if exists "Admins read library" on public.library_sessions;
create policy "Admins read library" on public.library_sessions
  for select using (public.is_admin());

drop policy if exists "Admins add to library" on public.library_sessions;
create policy "Admins add to library" on public.library_sessions
  for insert with check (public.is_admin());

drop policy if exists "Admins edit library" on public.library_sessions;
create policy "Admins edit library" on public.library_sessions
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins remove from library" on public.library_sessions;
create policy "Admins remove from library" on public.library_sessions
  for delete using (public.is_admin());

-- New tables here get no API grants automatically. RLS above still limits
-- every row to admins. service_role covers server routes and account deletion.
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.admins to service_role;
grant select, insert, update, delete on public.library_sessions to authenticated;
grant select, insert, update, delete on public.library_sessions to service_role;
