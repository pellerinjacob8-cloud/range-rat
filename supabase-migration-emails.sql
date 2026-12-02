-- App emails: welcome, weekly recap and practice nudge.
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys. Until it runs, the welcome
-- email still sends, the daily email job skips recaps and nudges, and the
-- Profile email switch stays hidden.

alter table public.profiles
  add column if not exists emails_enabled boolean not null default true,
  add column if not exists welcome_sent_at timestamptz,
  add column if not exists last_recap_at timestamptz,
  add column if not exists last_nudge_at timestamptz;

-- The Profile switch reads and writes emails_enabled (RLS already limits each
-- user to their own row). The email job and the unsubscribe link use the
-- service role. Re-granting on an existing table is harmless.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
