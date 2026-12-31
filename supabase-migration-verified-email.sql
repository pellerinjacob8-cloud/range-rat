-- Verified means this exact email: when an account's email changes, even by
-- calling Supabase directly, it goes back to unverified.
-- Run in the Supabase SQL Editor BEFORE merging the PR that adds this file.
-- The app that is live now keeps working with it, but merge soon after: until
-- then, someone who fixes a wrong email has to verify it again. Safe to run again.
-- Don't rerun supabase-migration-quick-signup.sql after this one.

begin;

-- Runs on every email change, whoever makes it. Comes first so this file
-- and a signup at the same moment can't deadlock.
create or replace function public.handle_email_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
    set email_verified_at = null,
        verified_email = null,
        email_changed_at = clock_timestamp()
    where id = new.id;
  return new;
end;
$$;

create or replace trigger on_auth_user_email_changed
  after update on auth.users
  for each row
  when (lower(old.email) is distinct from lower(new.email))
  execute function public.handle_email_change();

alter table public.profiles
  add column if not exists verified_email text,
  add column if not exists email_changed_at timestamptz;

-- App users can update their own profile row, so all of these stay server only.
create or replace function public.protect_email_verified()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.email_verified_at := null;
      new.verified_email := null;
      new.email_changed_at := null;
      new.verify_sent_at := null;
      new.verify_send_count := 0;
    else
      new.email_verified_at := old.email_verified_at;
      new.verified_email := old.verified_email;
      new.email_changed_at := old.email_changed_at;
      new.verify_sent_at := old.verify_sent_at;
      new.verify_send_count := old.verify_send_count;
    end if;
  end if;
  -- After an email change only mark_email_verified counts. The app version from
  -- before this file could still mark the new address without proof.
  if tg_op = 'UPDATE' and new.email_verified_at is not null
    and new.verified_email is null and new.email_changed_at is not null then
    new.email_verified_at := null;
  end if;
  return new;
end;
$$;

-- The server marks an email verified through this. It checks that the account
-- still has that email and holds it there, so a change at the same moment
-- can't slip through.
create or replace function public.mark_email_verified(p_user_id uuid, p_email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from auth.users
    where id = p_user_id and lower(email) = lower(p_email)
    for share;
  if not found then return false; end if;
  update public.profiles
    set email_verified_at = coalesce(email_verified_at, now()),
        verified_email = lower(p_email)
    where id = p_user_id;
  return found;
end;
$$;

revoke all on function public.mark_email_verified(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_email_verified(uuid, text) to service_role;
revoke all on function public.handle_email_change() from public, anon, authenticated;

-- Everyone verified today stays verified, for the email they have now.
update public.profiles p
  set verified_email = lower(u.email)
  from auth.users u
  where u.id = p.id
    and p.email_verified_at is not null
    and p.verified_email is null
    and p.email_changed_at is null;

commit;
