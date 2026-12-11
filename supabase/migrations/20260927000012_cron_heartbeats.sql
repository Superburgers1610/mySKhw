-- Monitoring: each cron route records when it last ran, so /api/health can tell a stopped job.
create table public.cron_heartbeats (          -- server only
  name    text primary key,
  ran_at  timestamptz not null default now()
);
alter table public.cron_heartbeats enable row level security;
revoke all on public.cron_heartbeats from anon, authenticated;
