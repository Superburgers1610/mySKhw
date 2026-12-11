-- Housekeeping to keep the database within the Free plan's 500 MB. One school year of check-offs
-- alone is about 300 MB (load test), so data nobody can see any more is removed.
set search_path = public, extensions;

-- When a class was archived, so its check-offs can go a year later. Set by the database, so an
-- archive and un-archive restarts the clock.
alter table public.classes add column archived_at timestamptz;
update public.classes set archived_at = now() where archived;

create or replace function public.stamp_archived()
returns trigger language plpgsql as $$
begin
  if new.archived and not old.archived then new.archived_at := now();
  elsif not new.archived then new.archived_at := null;
  end if;
  return new;
end $$;
create trigger classes_archived_at before update of archived on public.classes
  for each row execute function public.stamp_archived();

-- Per-user (or per-link) limits for the routes that cost the most (Google's API, the feed's
-- queries, account deletion). The server calls rate_ok with its own key; true means go ahead.
create table public.rate_hits (      -- server only
  key  text not null,
  at   timestamptz not null default now()
);
create index rate_hits_idx on public.rate_hits (key, at);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from anon, authenticated;

create or replace function public.rate_ok(p_key text, p_max int, p_window_min int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from rate_hits
      where key = p_key and at > now() - make_interval(mins => p_window_min)) >= p_max then
    return false;
  end if;
  insert into rate_hits (key) values (p_key);
  return true;
end $$;
revoke execute on function public.rate_ok(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_ok(text, int, int) to service_role;

-- Nightly at 03:47 Bangkok (20:47 UTC), after the calendar's full sync.
create or replace function public.housekeeping()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Items deleted over 30 days ago are gone for good (undo is long over; completions,
  -- counts and history go with them).
  delete from assignments where deleted_at < now() - interval '30 days';
  -- Edit history nobody reads in the app; kept 90 days for support questions.
  delete from assignment_history where changed_at < now() - interval '90 days';
  -- Rate-limit bookkeeping only needs the last few minutes.
  delete from join_attempts where attempted_at < now() - interval '1 day';
  delete from join_lookup_failures where failed_at < now() - interval '1 day';
  delete from rate_hits where at < now() - interval '1 day';
  -- A class archived for a year keeps its items but not who checked them off (the counts
  -- follow through the completions trigger).
  delete from completions where class_id in
    (select id from classes where archived and archived_at < now() - interval '1 year');
  -- pg_cron logs every run (two jobs a minute, ~1M rows a year).
  delete from cron.job_run_details where end_time < now() - interval '7 days';
end $$;
revoke execute on function public.housekeeping() from public, anon, authenticated;

select cron.schedule('myskhw-housekeeping', '47 20 * * *', $$ select public.housekeeping() $$);
