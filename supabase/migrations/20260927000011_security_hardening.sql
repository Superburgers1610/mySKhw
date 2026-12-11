-- Security hardening: close gaps in accounts, constraints and grants.
set search_path = public, extensions;

-- Accounts come from Google only. The Email provider is on by default in Supabase, and a
--    password sign-up with a real school address could otherwise create (or, with confirmations
--    off, take over) that person's account. Local development and tests keep passwords on.
alter table public.app_config add column allow_password_signups boolean not null default false;

create or replace function public.enforce_school_domain()
returns trigger language plpgsql security definer set search_path = public as $$
declare dom text := lower(split_part(new.email, '@', 2));
begin
  if not exists (select 1 from app_config where dom = any (allowed_domains)) then
    raise exception 'Please sign in with your school Google account.' using errcode = 'P0403';
  end if;
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google'
     and not coalesce((select allow_password_signups from app_config), false) then
    raise exception 'Please sign in with your school Google account.' using errcode = 'P0403';
  end if;
  return new;
end $$;

-- A timetable slot's subject must belong to the same class (a manager in two classes could
--    otherwise point one class's slot at the other's subject).
create or replace function public.slots_same_class()
returns trigger language plpgsql as $$
begin
  if not exists (select 1 from subjects s where s.id = new.subject_id and s.class_id = new.class_id) then
    raise exception 'subject does not belong to this class';
  end if;
  return new;
end $$;
create trigger slots_same_class before insert or update on public.timetable_slots
  for each row execute function public.slots_same_class();

-- Length limits on free-text columns (storage abuse).
alter table public.classes          add constraint school_year_len  check (char_length(school_year) <= 40);
alter table public.subjects         add constraint teacher_name_len check (char_length(teacher_name) <= 60);
alter table public.assignments      add constraint location_len     check (char_length(location) <= 120);
alter table public.timetable_slots  add constraint room_len         check (char_length(room) <= 60);
alter table public.push_subscriptions
  add constraint endpoint_len check (char_length(endpoint) <= 2048),
  add constraint keys_len     check (char_length(p256dh) <= 256 and char_length(auth) <= 256),
  add constraint agent_len    check (char_length(user_agent) <= 512);

-- Server-only tables: no table rights for the app's roles at all (row-level security already
--    blocks them; this is the second lock). Tables created later also got Supabase's default
--    grants for signed-out users.
revoke all on public.app_config, public.staff_allowlist, public.join_lookup_failures,
  public.join_attempts, public.notification_log, public.google_calendar_tokens,
  public.google_event_links, public.calendar_sync_queue
  from anon, authenticated;
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
grant execute on function public.preview_class(text) to anon;   -- the join preview
