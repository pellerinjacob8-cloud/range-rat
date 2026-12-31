-- Verified belongs to one address. When an account's email changes, clear
-- profiles.email_verified_at so the new address has to be proven again. Without
-- it, someone could verify their own email, then switch the account to an
-- address that isn't theirs and keep the verified mark.
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys, and safe to run again. It
-- changes nothing for existing accounts until one of them changes its email.

create or replace function public.unverify_changed_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles set email_verified_at = null where id = new.id;
  return new;
end;
$$;

revoke execute on function public.unverify_changed_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (lower(new.email) is distinct from lower(old.email))
  execute function public.unverify_changed_email();
