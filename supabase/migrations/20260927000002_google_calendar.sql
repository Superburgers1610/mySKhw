-- =====================================================================
-- mySKhw: Google Calendar live sync.
-- Server-only tables have RLS on and no client policies; the sync worker uses the service role.
-- The pg_cron schedules are not in this file; they come with the sync route (/api/cron/calendar-sync).
-- =====================================================================

-- The hosted database doesn't put `extensions` on the path during migrations.
set search_path = public, extensions;

create table public.google_calendar_connections (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  google_sub            text not null,
  google_email          text not null,
  calendar_id           text,                        -- the app-created "mySKhw" calendar
  status                text not null default 'active'
                        check (status in ('active', 'needs_reauth', 'error', 'disconnecting')),
  include_personal      boolean not null default true,
  include_announcements boolean not null default false,
  include_events        boolean not null default true,
  keep_completed        boolean not null default false, -- false = remove completed items
  use_google_reminders  boolean not null default false,
  last_synced_at        timestamptz,
  last_error            text,
  connected_at          timestamptz not null default now()
);

create table public.google_calendar_tokens (          -- server only
  user_id                  uuid primary key references public.google_calendar_connections (user_id) on delete cascade,
  refresh_token_ciphertext bytea not null,            -- AES-256-GCM
  refresh_token_iv         bytea not null,
  key_id                   text  not null,            -- supports key rotation
  granted_scopes           text[] not null,
  updated_at               timestamptz not null default now()
);

create table public.google_event_links (              -- server only
  user_id          uuid not null references public.profiles (id) on delete cascade,
  source_type      text not null check (source_type in ('assignment', 'personal_task')),
  source_id        uuid not null,
  google_event_id  text not null,                     -- 'msk' || replace(source_id::text,'-','')
  content_hash     text not null,                     -- hash of the last pushed event body
  pushed_at        timestamptz not null default now(),
  primary key (user_id, source_type, source_id)
);

create table public.calendar_sync_queue (             -- server only
  user_id          uuid not null references public.profiles (id) on delete cascade,
  source_type      text not null check (source_type in ('assignment', 'personal_task', 'full')),
  source_id        uuid not null,                     -- = user_id for 'full'
  enqueued_at      timestamptz not null default now(),
  attempts         int not null default 0,
  next_attempt_at  timestamptz not null default now(),
  primary key (user_id, source_type, source_id)
);
create index calendar_sync_queue_due_idx on public.calendar_sync_queue (next_attempt_at);

alter table public.google_calendar_connections enable row level security;
alter table public.google_calendar_tokens      enable row level security;
alter table public.google_event_links          enable row level security;
alter table public.calendar_sync_queue         enable row level security;

-- Users see their status and change sync options; creation and deletion happen server-side.
create policy gcal_conn_select on public.google_calendar_connections for select to authenticated
  using (user_id = auth.uid());
create policy gcal_conn_update on public.google_calendar_connections for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Restrict which columns the client may update
revoke update on public.google_calendar_connections from authenticated;
grant  update (include_personal, include_announcements, include_events, keep_completed, use_google_reminders)
  on public.google_calendar_connections to authenticated;

-- ---------- Enqueue helpers ------------------------------------------
create or replace function public.gcal_enqueue(p_user uuid, p_type text, p_source uuid)
returns void language sql security definer set search_path = public as $$
  insert into calendar_sync_queue (user_id, source_type, source_id)
  select p_user, p_type, p_source
  where exists (select 1 from google_calendar_connections c where c.user_id = p_user and c.status = 'active')
  on conflict (user_id, source_type, source_id)
  do update set enqueued_at = now(), next_attempt_at = least(calendar_sync_queue.next_attempt_at, now())
$$;

-- Assignment change -> every connected member of the class
create or replace function public.gcal_on_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into calendar_sync_queue (user_id, source_type, source_id)
  select m.user_id, 'assignment', new.id
  from memberships m
  join google_calendar_connections c on c.user_id = m.user_id and c.status = 'active'
  where m.class_id = new.class_id
  on conflict (user_id, source_type, source_id)
  do update set enqueued_at = now(), next_attempt_at = least(calendar_sync_queue.next_attempt_at, now());
  return null;
end $$;
create trigger gcal_assignment after insert or update on public.assignments
  for each row execute function public.gcal_on_assignment();

create or replace function public.gcal_on_completion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform gcal_enqueue(old.user_id, 'assignment', old.assignment_id);
  else perform gcal_enqueue(new.user_id, 'assignment', new.assignment_id); end if;
  return null;
end $$;
create trigger gcal_completion after insert or delete on public.completions
  for each row execute function public.gcal_on_completion();

create or replace function public.gcal_on_override()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform gcal_enqueue(old.user_id, 'assignment', old.assignment_id);
  else perform gcal_enqueue(new.user_id, 'assignment', new.assignment_id); end if;
  return null;
end $$;
create trigger gcal_override after insert or update or delete on public.personal_overrides
  for each row execute function public.gcal_on_override();

create or replace function public.gcal_on_personal_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform gcal_enqueue(old.user_id, 'personal_task', old.id);
  else perform gcal_enqueue(new.user_id, 'personal_task', new.id); end if;
  return null;
end $$;
create trigger gcal_personal_task after insert or update or delete on public.personal_tasks
  for each row execute function public.gcal_on_personal_task();

create or replace function public.gcal_on_membership()
returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if tg_op = 'DELETE' then u := old.user_id; else u := new.user_id; end if;
  perform gcal_enqueue(u, 'full', u);
  return null;
end $$;
create trigger gcal_membership after insert or delete on public.memberships
  for each row execute function public.gcal_on_membership();

create or replace function public.gcal_on_options()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.include_personal, new.include_announcements, new.include_events,
      new.keep_completed, new.use_google_reminders)
     is distinct from
     (old.include_personal, old.include_announcements, old.include_events,
      old.keep_completed, old.use_google_reminders) then
    perform gcal_enqueue(new.user_id, 'full', new.user_id);
  end if;
  return null;
end $$;
create trigger gcal_options after update on public.google_calendar_connections
  for each row execute function public.gcal_on_options();

-- ---------- Worker helpers (service role only) -------------------------
create or replace function public.claim_calendar_jobs(p_limit int default 200)
returns setof public.calendar_sync_queue
language plpgsql security definer set search_path = public as $$
begin
  return query
  with picked as (
    select q.user_id, q.source_type, q.source_id
    from calendar_sync_queue q
    join google_calendar_connections c on c.user_id = q.user_id and c.status = 'active'
    where q.next_attempt_at <= now()
    order by q.source_type = 'full' desc, q.enqueued_at      -- full syncs first
    limit p_limit
    for update of q skip locked
  )
  delete from calendar_sync_queue q
  using picked p
  where q.user_id = p.user_id and q.source_type = p.source_type and q.source_id = p.source_id
  returning q.*;
end $$;
-- The worker re-inserts a failed job with attempts + 1 and a backoff next_attempt_at.

revoke execute on function public.gcal_enqueue(uuid, text, uuid),
                          public.claim_calendar_jobs(int)
  from public, anon, authenticated;
grant execute on function public.claim_calendar_jobs(int) to service_role;
