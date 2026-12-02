-- Lock profiles.is_pro so only the server can change it.
-- Ran in the Supabase SQL Editor on 2026-12-02.
-- RLS lets each user update their own profile row, which included is_pro.
-- This trigger keeps is_pro unchanged for app users (authenticated or anon).
-- The Stripe webhook uses the service role and the SQL Editor has no JWT
-- role, so both can still set it. Safe to run again.

create or replace function public.protect_is_pro()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.is_pro := false;
    elsif new.is_pro is distinct from old.is_pro then
      new.is_pro := old.is_pro;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_is_pro on public.profiles;
create trigger protect_is_pro
  before insert or update on public.profiles
  for each row execute function public.protect_is_pro();
