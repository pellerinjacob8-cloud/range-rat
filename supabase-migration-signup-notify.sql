-- Signup notification email to the founder, sent once per signup after the
-- name step (with name, email and Free or Pro), or 30 minutes after account
-- creation with just the email if no name was entered.
-- Run in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Safe to run before or after the code deploys. Until it runs, the founder
-- email keeps going out at account creation like before (email only).

alter table public.profiles
  add column if not exists signup_notified_at timestamptz;

-- Everyone who already signed up has been reported. Without this the first
-- sweep would email the founder about every existing account.
update public.profiles
  set signup_notified_at = now()
  where signup_notified_at is null;

-- The server routes use the service role. Re-granting is harmless.
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- Every 10 minutes, report any signup still not reported 30 minutes after
-- account creation (people who never finished the name step). The endpoint
-- only ever emails the founder, once per signup, so it needs no secret.
create extension if not exists pg_cron;

select cron.unschedule('signup-notify-sweep')
  where exists (select 1 from cron.job where jobname = 'signup-notify-sweep');

select cron.schedule(
  'signup-notify-sweep',
  '*/10 * * * *',
  $$ select net.http_post(
       url := 'https://www.rangeratapp.com/api/notify-signup?sweep=1',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb
     ); $$
);
