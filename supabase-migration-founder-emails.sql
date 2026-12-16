-- Founder emails: Pro thank you (about 3 days after upgrading) and the day 3
-- signup email (one session link to try). Each goes once per account.
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys. Until it runs, the daily
-- email job skips these two emails and everything else sends as before.

alter table public.profiles
  add column if not exists pro_thanks_sent_at timestamptz,
  add column if not exists day3_sent_at timestamptz;

-- Mark everyone who is already here as done, so only new upgrades and new
-- signups get these. The Pro members and recent signups were emailed by hand.
update public.profiles set pro_thanks_sent_at = now()
  where is_pro and pro_thanks_sent_at is null;
update public.profiles set day3_sent_at = now()
  where day3_sent_at is null;

-- The email job uses the service role. Re-granting is harmless.
grant select, insert, update, delete on public.profiles to service_role;
