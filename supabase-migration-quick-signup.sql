-- Quick signup: name saved at account creation, and our own "email verified"
-- flag. Needed because Supabase marks every new email as confirmed once
-- Confirm email is turned off, so auth.users.email_confirmed_at stops meaning
-- the golfer opened anything.
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys, and safe to run again. Until
-- it runs, the app hides everything about verifying and emails go out as before.

alter table public.profiles
  add column if not exists email_verified_at timestamptz,
  add column if not exists verify_sent_at timestamptz,
  add column if not exists verify_send_count integer not null default 0;

-- App users can update their own profile row, so keep these server only
-- (same idea as protect_is_pro). api/verify-email.ts uses the service role.
create or replace function public.protect_email_verified()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.email_verified_at := null;
      new.verify_sent_at := null;
      new.verify_send_count := 0;
    else
      new.email_verified_at := old.email_verified_at;
      new.verify_sent_at := old.verify_sent_at;
      new.verify_send_count := old.verify_send_count;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_email_verified on public.profiles;
create trigger protect_email_verified
  before insert or update on public.profiles
  for each row execute function public.protect_email_verified();

-- Creates the profile row with every new account (existing trigger
-- on_auth_user_created). Now also saves the name and handicap typed at
-- signup, so the welcome email can use the name. A bad value is left out and
-- never blocks the signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  hcp_text text := new.raw_user_meta_data ->> 'handicap';
  hcp numeric := null;
begin
  if hcp_text ~ '^-?[0-9]{1,2}(\.[0-9])?$' then
    hcp := hcp_text::numeric;
    if hcp < -10 or hcp > 54 then hcp := null; end if;
  end if;
  insert into public.profiles (id, first_name, handicap, created_date)
  values (
    new.id,
    left(btrim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), 40),
    hcp,
    (extract(epoch from now()) * 1000)::bigint
  );
  return new;
end;
$$;

-- Everyone who already confirmed with a code or link is verified. A real
-- confirmation always comes seconds after the account is created; the
-- automatic one (Confirm email off) happens at the same moment, so it is left
-- out. That makes this safe to run again at any time.
update public.profiles p
  set email_verified_at = u.email_confirmed_at
  from auth.users u
  where u.id = p.id
    and p.email_verified_at is null
    and u.email_confirmed_at > u.created_at + interval '2 seconds'
    and coalesce(u.raw_app_meta_data ->> 'email_changed', '') <> 'true';

-- Re-granting on an existing table is harmless.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
