-- When each handicap_history row was saved, so a round backlogged into an
-- earlier week shows on the golf calendar without counting toward the weekly
-- streak. Run once in the Supabase SQL Editor.
--
-- Added without a default first so existing rows stay null (the app treats
-- null as logged on time and keeps them in the streak). New rows get now().

alter table public.handicap_history add column if not exists logged_at timestamptz;
alter table public.handicap_history alter column logged_at set default now();

-- The table already has its grants; a new column inherits them.
