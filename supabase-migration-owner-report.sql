-- Owner report migration (Sunday numbers email)
-- Run in Supabase SQL Editor (Dashboard -> SQL Editor -> New query -> paste -> Run).
-- Lets the server (api/email-cron.ts, Sunday numbers email to the owner) read
-- app_events to count active users and upgrade page views. App users still
-- have insert only, no select. Safe to run more than once.

grant select on public.app_events to service_role;
