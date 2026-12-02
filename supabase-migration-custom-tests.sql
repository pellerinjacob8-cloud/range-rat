-- Build a test: tests golfers make on the Test tab (every block scored).
-- Results go in the existing test_attempts table as test_id 'custom:<id>',
-- so only the test definitions need a new table.
-- Run in the Supabase SQL Editor before the code deploys. Until it runs,
-- saving a new test shows an error and nothing else changes.

create table if not exists public.custom_tests (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  blocks jsonb not null,
  created_at bigint not null,
  shared_by text,
  primary key (user_id, id)
);

alter table public.custom_tests enable row level security;

drop policy if exists "Users read own custom tests" on public.custom_tests;
create policy "Users read own custom tests" on public.custom_tests
  for select using (auth.uid() = user_id);

drop policy if exists "Users insert own custom tests" on public.custom_tests;
create policy "Users insert own custom tests" on public.custom_tests
  for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own custom tests" on public.custom_tests;
create policy "Users update own custom tests" on public.custom_tests
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own custom tests" on public.custom_tests;
create policy "Users delete own custom tests" on public.custom_tests
  for delete using (auth.uid() = user_id);

-- Tables made in the SQL Editor get no API access on this project, so grant
-- it here. RLS above still limits each user to their own rows. service_role
-- is used by api/delete-account.ts to clear this table.
grant select, insert, update, delete on public.custom_tests to authenticated;
grant select, insert, update, delete on public.custom_tests to service_role;
