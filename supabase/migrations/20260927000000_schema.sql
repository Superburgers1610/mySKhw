-- =====================================================================
-- mySKhw schema: tables, triggers, row-level security, RPCs and realtime.
-- Completion privacy: a completion row is readable only by its user and the class's teachers.
-- Students see counts via assignment_stats.
-- =====================================================================

-- The hosted database doesn't put `extensions` on the path during migrations.
set search_path = public, extensions;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext   with schema extensions;

-- Supabase grants EXECUTE on new functions to anon and authenticated by default. Nothing here is
-- callable unless granted at the bottom of a migration.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------- Enums -----------------------------------------------------
create type public.member_role as enum ('STUDENT', 'STUDENT_MANAGER', 'TEACHER');
create type public.item_type   as enum ('HOMEWORK', 'TEST', 'PROJECT', 'QUIZ', 'EVENT', 'ANNOUNCEMENT');

-- The 10 subject color slots plus neutral, shared by subjects and avatars.
create domain public.color_slot as text check (value in (
  'blue', 'teal', 'green', 'ochre', 'rust', 'wine', 'violet', 'olive', 'pine', 'plum', 'neutral'));

-- ---------- Profiles --------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text   not null check (char_length(full_name) between 2 and 40),
  username      extensions.citext not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_url    text,
  avatar_color  public.color_slot not null default 'blue',
  locale        text   not null default 'en' check (locale in ('en', 'th')),
  year_format   text   not null default 'gregorian' check (year_format in ('buddhist', 'gregorian')),
  time_format   text   not null default '12h' check (time_format in ('12h', '24h')),
  timezone      text   not null default 'Asia/Bangkok',
  onboarding_intent text check (onboarding_intent in ('student', 'teacher')),
  created_at    timestamptz not null default now()
);

-- ---------- Classes, subjects, members --------------------------------
create table public.classes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 3 and 60),
  school_year  text,
  -- Code alphabet: no I, L, O, 0 or 1.
  code         char(6) not null unique check (code ~ '^[A-HJKMNP-Z2-9]{6}$'),
  timezone     text not null default 'Asia/Bangkok',
  archived     boolean not null default false,
  created_by   uuid not null references public.profiles (id),  -- the class owner
  created_at   timestamptz not null default now()
);

create table public.subjects (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.classes (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  color         public.color_slot not null,
  teacher_name  text,
  sort_order    int  not null default 0,
  unique (class_id, name)
);

create table public.memberships (
  id         uuid not null unique default gen_random_uuid(),  -- the app's membership id
  class_id   uuid not null references public.classes (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.member_role not null default 'STUDENT',
  joined_at  timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- A staff member asking to co-teach with the class code; the owner approves it.
create table public.co_teacher_requests (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.classes (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (class_id, user_id)
);

-- ---------- Permission helpers (security definer avoids RLS recursion) --
create or replace function public.my_role(p_class uuid)
returns public.member_role language sql stable security definer set search_path = public as $$
  select role from memberships where class_id = p_class and user_id = auth.uid()
$$;

create or replace function public.is_member(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where class_id = p_class and user_id = auth.uid())
$$;

create or replace function public.can_manage(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(my_role(p_class) in ('STUDENT_MANAGER', 'TEACHER'), false)
$$;

-- Owner or co-teacher: every teacher-only rule, including rosters, covers both.
create or replace function public.is_teacher(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(my_role(p_class) = 'TEACHER', false)
$$;

-- Owner only: co-teachers, requests, a new code, archive.
create or replace function public.is_owner(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = p_class and created_by = auth.uid())
$$;

create or replace function public.shares_class_with(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships a join memberships b using (class_id)
    where a.user_id = auth.uid() and b.user_id = p_user)
$$;

-- ---------- Assignments ------------------------------------------------
create table public.assignments (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  subject_id   uuid references public.subjects (id) on delete restrict,
  title        text not null check (char_length(title) between 1 and 120),
  type         public.item_type not null,
  description  text check (char_length(description) <= 5000),
  due_on       date,               -- local date in class timezone; null = no due date
  due_time     time,               -- null = all-day
  end_time     time,               -- EVENT only
  location     text,               -- EVENT only
  pinned       boolean not null default false,  -- undated ANNOUNCEMENT kept up past 14 days
  workload     smallint check (workload between 1 and 5),
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (id),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,        -- soft delete (undo + sync)
  constraint workload_by_type check (
    (type in ('EVENT', 'ANNOUNCEMENT') and workload is null) or
    (type not in ('EVENT', 'ANNOUNCEMENT') and workload is not null)),
  constraint event_needs_date check (type <> 'EVENT' or due_on is not null),
  constraint event_fields_only_on_events check (type = 'EVENT' or (end_time is null and location is null)),
  constraint pinned_only_on_announcements check (type = 'ANNOUNCEMENT' or not pinned),
  constraint subject_required check (type in ('EVENT', 'ANNOUNCEMENT') or subject_id is not null)
);
create index assignments_class_due_idx on public.assignments (class_id, due_on) where deleted_at is null;
create index assignments_updated_idx   on public.assignments (class_id, updated_at);

create table public.assignment_history (
  id             bigint generated always as identity primary key,
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  changed_by     uuid references public.profiles (id),
  changed_at     timestamptz not null default now(),
  old_row        jsonb,
  new_row        jsonb
);

-- ---------- Completions (private) + stats (public to members) ----------
create table public.completions (
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  class_id       uuid not null references public.classes (id) on delete cascade, -- set by trigger
  completed_at   timestamptz not null default now(),
  primary key (assignment_id, user_id)
);
create index completions_class_idx on public.completions (class_id);
create index completions_user_idx  on public.completions (user_id);

create table public.assignment_stats (
  assignment_id    uuid primary key references public.assignments (id) on delete cascade,
  class_id         uuid not null references public.classes (id) on delete cascade,
  completion_count int  not null default 0
);

-- ---------- Personal data (each user sees only their own rows) ---------
create table public.personal_overrides (
  user_id            uuid not null references public.profiles (id) on delete cascade,
  assignment_id      uuid not null references public.assignments (id) on delete cascade,
  due_on             date not null,
  due_time           time,
  seen_class_due_on  date,
  primary key (user_id, assignment_id)
);

create table public.personal_tasks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 120),
  notes         text check (char_length(notes) <= 2000),
  due_on        date,
  due_time      time,
  workload      smallint not null default 1 check (workload between 1 and 5),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index personal_tasks_user_idx on public.personal_tasks (user_id, due_on);

-- ---------- Timetable --------------------------------------------------
create table public.timetable_settings (
  class_id          uuid primary key references public.classes (id) on delete cascade,
  include_saturday  boolean not null default false,
  include_sunday    boolean not null default false
);

create table public.bell_periods (
  id             uuid primary key default gen_random_uuid(),
  class_id       uuid not null references public.classes (id) on delete cascade,
  sort_order     int  not null,
  period_number  smallint,                 -- null for breaks
  label          text,                     -- e.g. 'Lunch'
  starts         time not null,
  ends           time not null check (ends > starts),
  unique (class_id, sort_order)
);

create table public.timetable_slots (
  id             uuid primary key default gen_random_uuid(),
  class_id       uuid not null references public.classes (id) on delete cascade,
  day_of_week    smallint not null check (day_of_week between 0 and 6),
  period_number  smallint not null,
  subject_id     uuid not null references public.subjects (id) on delete cascade,
  room           text,
  unique (class_id, day_of_week, period_number)
);

-- ---------- Calendar feed, notifications -------------------------------
create table public.calendar_tokens (
  user_id                uuid primary key references public.profiles (id) on delete cascade,
  token_hash             bytea not null unique,   -- sha256(token); raw token shown to user once
  include_personal       boolean not null default true,
  include_announcements  boolean not null default false,
  include_events         boolean not null default true,
  created_at             timestamptz not null default now()
);

create table public.notification_settings (
  user_id             uuid primary key references public.profiles (id) on delete cascade,
  enabled             boolean not null default false,
  daily_summary_at    time,                       -- null = off
  class_updates       boolean not null default true,
  quiet_from          time,
  quiet_to            time,
  updated_at          timestamptz not null default now()
);

create table public.notification_rules (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  item_type   public.item_type not null check (item_type <> 'ANNOUNCEMENT'),
  offset_min  int not null check (offset_min between 5 and 20160),   -- 5 min .. 14 days
  primary key (user_id, item_type, offset_min)
);

create table public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

-- server-only tables (no client policies)
create table public.notification_log (
  dedupe_key  text primary key,     -- e.g. 'rem:{user}:{assignment}:{offset}:{due_on}'
  user_id     uuid not null,
  sent_at     timestamptz not null default now()
);
-- Failed code lookups per user: only failures count, 10 per 10 minutes.
create table public.join_attempts (
  user_id       uuid not null,
  attempted_at  timestamptz not null default now()
);
create index join_attempts_idx on public.join_attempts (user_id, attempted_at);

-- =====================================================================
-- Triggers
-- =====================================================================

-- New auth user -> profile
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare base text; candidate text; n int := 0;
begin
  base := lower(regexp_replace(split_part(new.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := base || 'user'; end if;
  base := left(base, 16);
  candidate := base;
  while exists (select 1 from profiles where username = candidate) loop
    n := n + 1; candidate := base || n::text;
  end loop;
  insert into profiles (id, full_name, username, avatar_url)
  values (new.id,
          left(coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), initcap(base)), 40),
          candidate,
          new.raw_user_meta_data ->> 'avatar_url');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Assignments: audit fields; the class, author and creation time never change after insert
create or replace function public.assignments_before_write()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.class_id   := old.class_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  if new.subject_id is not null and not exists (
       select 1 from public.subjects s where s.id = new.subject_id and s.class_id = new.class_id) then
    raise exception 'subject does not belong to this class';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger assignments_bw before insert or update on public.assignments
  for each row execute function public.assignments_before_write();

create or replace function public.assignments_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into assignment_stats (assignment_id, class_id) values (new.id, new.class_id);
  end if;
  insert into assignment_history (assignment_id, changed_by, old_row, new_row)
  values (new.id, auth.uid(),
          case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return null;
end $$;
create trigger assignments_aw after insert or update on public.assignments
  for each row execute function public.assignments_after_write();

-- Completions: fill class_id and user_id, validate, maintain stats
create or replace function public.completions_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select class_id, type, deleted_at into a from assignments where id = new.assignment_id;
  if a is null or a.deleted_at is not null then raise exception 'assignment not found'; end if;
  if a.type in ('EVENT', 'ANNOUNCEMENT') then raise exception 'this item cannot be completed'; end if;
  new.class_id := a.class_id;
  new.user_id := auth.uid();
  new.completed_at := now();
  return new;
end $$;
create trigger completions_bi before insert on public.completions
  for each row execute function public.completions_before_insert();

create or replace function public.completions_after_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update assignment_stats set completion_count = completion_count + 1 where assignment_id = new.assignment_id;
  else
    update assignment_stats set completion_count = greatest(completion_count - 1, 0) where assignment_id = old.assignment_id;
  end if;
  return null;
end $$;
create trigger completions_ac after insert or delete on public.completions
  for each row execute function public.completions_after_change();

-- Leaving a class removes that user's completions and overrides there
create or replace function public.memberships_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from completions where class_id = old.class_id and user_id = old.user_id;
  delete from personal_overrides po using assignments a
   where po.assignment_id = a.id and a.class_id = old.class_id and po.user_id = old.user_id;
  return null;
end $$;
create trigger memberships_ad after delete on public.memberships
  for each row execute function public.memberships_after_delete();

-- =====================================================================
-- Row-level security
-- =====================================================================
alter table public.profiles             enable row level security;
alter table public.classes              enable row level security;
alter table public.subjects             enable row level security;
alter table public.memberships          enable row level security;
alter table public.co_teacher_requests  enable row level security;
alter table public.assignments          enable row level security;
alter table public.assignment_history   enable row level security;
alter table public.completions          enable row level security;
alter table public.assignment_stats     enable row level security;
alter table public.personal_overrides   enable row level security;
alter table public.personal_tasks       enable row level security;
alter table public.timetable_settings   enable row level security;
alter table public.bell_periods         enable row level security;
alter table public.timetable_slots      enable row level security;
alter table public.calendar_tokens      enable row level security;
alter table public.notification_settings enable row level security;
alter table public.notification_rules   enable row level security;
alter table public.push_subscriptions   enable row level security;
alter table public.notification_log     enable row level security;  -- no policies: server only
alter table public.join_attempts        enable row level security;  -- no policies: server only

-- profiles: yourself and people you share a class with. Username, name and avatar are editable.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_class_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant  update (full_name, username, avatar_color, locale, year_format, time_format, timezone, onboarding_intent)
  on public.profiles to authenticated;

-- classes (insert via create_class; new code via regenerate_code). Owner edits name, year, archive.
create policy classes_select on public.classes for select to authenticated
  using (public.is_member(id));
create policy classes_update on public.classes for update to authenticated
  using (public.is_owner(id)) with check (public.is_owner(id));
revoke update on public.classes from authenticated;
grant  update (name, school_year, timezone, archived) on public.classes to authenticated;

-- subjects
create policy subjects_select on public.subjects for select to authenticated using (public.is_member(class_id));
create policy subjects_insert on public.subjects for insert to authenticated with check (public.can_manage(class_id));
create policy subjects_update on public.subjects for update to authenticated
  using (public.can_manage(class_id)) with check (public.can_manage(class_id));
-- delete via remove_subject RPC (handles reassignment)

-- memberships (insert via join_class / create_class / co-teacher RPCs; role change via set_manager).
-- Delete: anyone but the owner may leave; teachers remove students and managers; the owner
-- removes co-teachers. Nobody removes the owner.
create policy memberships_select on public.memberships for select to authenticated using (public.is_member(class_id));
create policy memberships_delete on public.memberships for delete to authenticated
  using (
    (user_id = auth.uid() and not public.is_owner(class_id))
    or (role <> 'TEACHER' and public.is_teacher(class_id))
    or (role = 'TEACHER' and user_id <> auth.uid() and public.is_owner(class_id)));

-- co-teacher requests: the class's teachers and the requester see them; RPCs write them
create policy requests_select on public.co_teacher_requests for select to authenticated
  using (user_id = auth.uid() or public.is_teacher(class_id));

-- assignments (soft delete = update deleted_at)
create policy assignments_select on public.assignments for select to authenticated using (public.is_member(class_id));
create policy assignments_insert on public.assignments for insert to authenticated with check (public.can_manage(class_id));
create policy assignments_update on public.assignments for update to authenticated
  using (public.can_manage(class_id)) with check (public.can_manage(class_id));

create policy history_select on public.assignment_history for select to authenticated
  using (exists (select 1 from public.assignments a where a.id = assignment_id and public.can_manage(a.class_id)));

-- completions: the user who completed it or the class's teachers only; teachers never check off
create policy completions_select on public.completions for select to authenticated
  using (user_id = auth.uid() or public.is_teacher(class_id));
create policy completions_insert on public.completions for insert to authenticated
  with check (user_id = auth.uid() and public.my_role(class_id) in ('STUDENT', 'STUDENT_MANAGER'));
create policy completions_delete on public.completions for delete to authenticated
  using (user_id = auth.uid());

create policy stats_select on public.assignment_stats for select to authenticated using (public.is_member(class_id));

-- personal data
create policy overrides_all on public.personal_overrides for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (
    select 1 from public.assignments a
    where a.id = assignment_id
      and public.my_role(a.class_id) in ('STUDENT', 'STUDENT_MANAGER')
      and a.type not in ('EVENT', 'ANNOUNCEMENT')));
create policy personal_tasks_all on public.personal_tasks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- timetable
create policy tt_settings_select on public.timetable_settings for select to authenticated using (public.is_member(class_id));
create policy tt_settings_update on public.timetable_settings for update to authenticated
  using (public.can_manage(class_id)) with check (public.can_manage(class_id));
create policy bell_select on public.bell_periods for select to authenticated using (public.is_member(class_id));
create policy bell_write  on public.bell_periods for all to authenticated
  using (public.can_manage(class_id)) with check (public.can_manage(class_id));
create policy slots_select on public.timetable_slots for select to authenticated using (public.is_member(class_id));
create policy slots_write  on public.timetable_slots for all to authenticated
  using (public.can_manage(class_id)) with check (public.can_manage(class_id));

-- calendar & notifications (own rows only; token hash written by server RPC)
create policy cal_select on public.calendar_tokens for select to authenticated using (user_id = auth.uid());
create policy cal_update on public.calendar_tokens for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.calendar_tokens from authenticated;
grant  update (include_personal, include_announcements, include_events) on public.calendar_tokens to authenticated;
create policy notif_settings_all on public.notification_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_rules_all on public.notification_rules for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_all on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Nothing is readable or writable without signing in.
revoke all on all tables in schema public from anon;

-- =====================================================================
-- RPC functions (security definer; each checks permissions itself)
-- =====================================================================

create or replace function public.gen_class_code()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from classes where code = c);
  end loop;
  return c;
end $$;

-- Only school staff create classes. is_staff_email is defined in the single-school migration.
-- p_subjects: [{"name": "Math", "color": "blue"}, ...]; the app picks the colors (domain/).
create or replace function public.create_class(p_name text, p_school_year text, p_subjects jsonb)
returns public.classes language plpgsql security definer set search_path = public as $$
declare c classes; s jsonb; i int := 0;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_staff_email((select email from auth.users where id = auth.uid())) then
    raise exception 'Only school staff can create classes.' using errcode = 'P0403';
  end if;
  insert into classes (name, school_year, code, created_by)
  values (trim(p_name), nullif(trim(p_school_year), ''), gen_class_code(), auth.uid())
  returning * into c;
  insert into memberships (class_id, user_id, role) values (c.id, auth.uid(), 'TEACHER');
  insert into timetable_settings (class_id) values (c.id);
  for s in select * from jsonb_array_elements(coalesce(p_subjects, '[]')) loop
    insert into subjects (class_id, name, color, sort_order)
    values (c.id, trim(s ->> 'name'), coalesce(s ->> 'color', 'neutral'), i);
    i := i + 1;
  end loop;
  -- default 8-period day, 08:00 start, 50-minute periods, lunch after P4
  insert into bell_periods (class_id, sort_order, period_number, label, starts, ends) values
    (c.id, 1, 1, null, '08:00', '08:50'), (c.id, 2, 2, null, '08:50', '09:40'),
    (c.id, 3, 3, null, '09:40', '10:30'), (c.id, 4, 4, null, '10:30', '11:20'),
    (c.id, 5, null, 'Lunch', '11:20', '12:20'),
    (c.id, 6, 5, null, '12:20', '13:10'), (c.id, 7, 6, null, '13:10', '14:00'),
    (c.id, 8, 7, null, '14:00', '14:50'), (c.id, 9, 8, null, '14:50', '15:40');
  return c;
end $$;

-- Only failed lookups count (a whole homeroom shares one school IP): 10 per 10 minutes per user.
-- Failures are recorded without raising, so the insert isn't rolled back.
create or replace function public.check_join_rate()
returns void language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from join_attempts
       where user_id = auth.uid() and attempted_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many attempts, try again in a few minutes' using errcode = 'P0429';
  end if;
end $$;

create or replace function public.find_class_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  perform check_join_rate();
  select id into cid from classes where code = upper(replace(trim(p_code), ' ', '')) and not archived;
  if cid is null then insert into join_attempts (user_id) values (auth.uid()); end if;
  return cid;
end $$;

-- The /join preview card: public facts only, never students' names.
create or replace function public.preview_class(p_code text)
returns table (class_id uuid, name text, school_year text, teacher_name text,
               member_count int, subject_count int, due_this_week int, already_member boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare cid uuid := find_class_by_code(p_code);
begin
  return query
  select c.id, c.name, c.school_year,
         (select p.full_name from profiles p where p.id = c.created_by),
         (select count(*)::int from memberships m where m.class_id = c.id and m.role <> 'TEACHER'),
         (select count(*)::int from subjects s where s.class_id = c.id),
         (select count(*)::int from assignments a
           where a.class_id = c.id and a.deleted_at is null and a.type not in ('EVENT', 'ANNOUNCEMENT')
             and a.due_on between (now() at time zone c.timezone)::date
                              and (now() at time zone c.timezone)::date + 6),
         exists (select 1 from memberships m where m.class_id = c.id and m.user_id = auth.uid())
  from classes c
  where c.id = cid;
end $$;

-- Join with a code: students join at once; staff send a co-teacher request.
-- Returns {"kind": "joined" | "requested" | "already" | "notFound", "classId": uuid}.
create or replace function public.join_class(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  cid := find_class_by_code(p_code);
  if cid is null then return jsonb_build_object('kind', 'notFound'); end if;
  if exists (select 1 from memberships where class_id = cid and user_id = me) then
    return jsonb_build_object('kind', 'already', 'classId', cid);
  end if;
  if is_staff_email((select email from auth.users where id = me)) then
    insert into co_teacher_requests (class_id, user_id) values (cid, me) on conflict do nothing;
    return jsonb_build_object('kind', 'requested', 'classId', cid);
  end if;
  insert into memberships (class_id, user_id, role) values (cid, me, 'STUDENT');
  return jsonb_build_object('kind', 'joined', 'classId', cid);
end $$;

create or replace function public.regenerate_code(p_class uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_owner(p_class) then raise exception 'forbidden'; end if;
  c := gen_class_code();
  update classes set code = c where id = p_class;
  return c;
end $$;

-- Owner or co-teacher
create or replace function public.set_manager(p_class uuid, p_user uuid, p_is_manager boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_teacher(p_class) then raise exception 'forbidden'; end if;
  update memberships
     set role = case when p_is_manager then 'STUDENT_MANAGER'::member_role else 'STUDENT'::member_role end
   where class_id = p_class and user_id = p_user and role <> 'TEACHER';
end $$;

-- Owner adds a staff member as co-teacher by school email. They must have signed in once,
-- so their profile exists. Returns 'added' | 'already' | 'notStaff' | 'notSignedUp'.
create or replace function public.add_coteacher(p_class uuid, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not is_owner(p_class) then raise exception 'forbidden'; end if;
  if not is_staff_email(lower(trim(p_email))) then return 'notStaff'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then return 'notSignedUp'; end if;
  if exists (select 1 from memberships where class_id = p_class and user_id = uid and role = 'TEACHER') then
    return 'already';
  end if;
  insert into memberships (class_id, user_id, role) values (p_class, uid, 'TEACHER')
  on conflict (class_id, user_id) do update set role = 'TEACHER';
  delete from co_teacher_requests where class_id = p_class and user_id = uid;
  return 'added';
end $$;

-- Owner approves or declines a co-teacher request.
create or replace function public.resolve_coteacher_request(p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r co_teacher_requests;
begin
  select * into r from co_teacher_requests where id = p_request;
  if r is null or not is_owner(r.class_id) then raise exception 'forbidden'; end if;
  delete from co_teacher_requests where id = p_request;
  if p_approve then
    insert into memberships (class_id, user_id, role) values (r.class_id, r.user_id, 'TEACHER')
    on conflict (class_id, user_id) do update set role = 'TEACHER';
  end if;
end $$;

create or replace function public.remove_subject(p_subject uuid, p_reassign_to uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  select class_id into cid from subjects where id = p_subject;
  if cid is null or not can_manage(cid) then raise exception 'forbidden'; end if;
  if p_reassign_to is not null and not exists (select 1 from subjects where id = p_reassign_to and class_id = cid) then
    raise exception 'invalid target subject';
  end if;
  if p_reassign_to is null and exists (
       select 1 from assignments where subject_id = p_subject and type not in ('EVENT','ANNOUNCEMENT')) then
    raise exception 'graded item types need a subject; choose one to reassign to';
  end if;
  update assignments set subject_id = p_reassign_to where subject_id = p_subject;
  delete from subjects where id = p_subject;   -- timetable slots cascade
end $$;

-- Teacher overview: per-student summary, teachers only. The rate is null when nothing was due.
create or replace function public.student_summaries(p_class uuid)
returns table (user_id uuid, full_name text, completion_rate_14d numeric, overdue_count int, due_next_7d int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare today date;
begin
  if not is_teacher(p_class) then raise exception 'forbidden'; end if;
  select (now() at time zone c.timezone)::date into today from classes c where c.id = p_class;
  return query
  with items as (
    select a.id, a.due_on from assignments a
    where a.class_id = p_class and a.deleted_at is null
      and a.type not in ('EVENT','ANNOUNCEMENT') and a.due_on is not null
  ), students as (
    select m.user_id, p.full_name from memberships m join profiles p on p.id = m.user_id
    where m.class_id = p_class and m.role in ('STUDENT','STUDENT_MANAGER')
  )
  select s.user_id, s.full_name,
    round(100.0 * count(c.assignment_id) filter (where i.due_on between today - 14 and today - 1)
          / nullif(count(i.id) filter (where i.due_on between today - 14 and today - 1), 0)),
    (count(i.id) filter (where i.due_on < today and c.assignment_id is null))::int,
    (count(i.id) filter (where i.due_on between today and today + 6 and c.assignment_id is null))::int
  from students s
  left join items i on true
  left join completions c on c.assignment_id = i.id and c.user_id = s.user_id
  group by s.user_id, s.full_name;
end $$;

-- Calendar token: returns the raw token once; stores only its hash
create or replace function public.reset_calendar_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare raw text := encode(gen_random_bytes(18), 'base64');
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  raw := translate(raw, '+/=', '-_');            -- url-safe, 24 chars
  insert into calendar_tokens (user_id, token_hash) values (auth.uid(), digest(raw, 'sha256'))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
  return raw;
end $$;

-- =====================================================================
-- Realtime (Supabase Broadcast, private channels)
-- =====================================================================

-- Who may receive which topic
create policy realtime_receive on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast' and (
    realtime.topic() = 'user:' || auth.uid()::text
    or (realtime.topic() ~ '^class:[0-9a-f-]{36}$'
        and public.is_member(substring(realtime.topic() from 7 for 36)::uuid))
    or (realtime.topic() ~ '^class:[0-9a-f-]{36}:teacher$'
        and public.is_teacher(substring(realtime.topic() from 7 for 36)::uuid))
  )
);

-- Assignment changes -> class channel
create or replace function public.broadcast_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare ev text := 'ASSIGNMENT_UPDATED';
begin
  if tg_op = 'INSERT' then
    ev := 'ASSIGNMENT_CREATED';
  elsif new.deleted_at is not null and old.deleted_at is null then
    ev := 'ASSIGNMENT_DELETED';
  end if;
  perform realtime.send(jsonb_build_object('assignment', to_jsonb(new)), ev,
                        'class:' || new.class_id::text, true);
  return null;
end $$;
create trigger assignments_broadcast after insert or update on public.assignments
  for each row execute function public.broadcast_assignment();

-- Completion changes: the count goes to the class; who completed it goes only to teachers and that user.
create or replace function public.broadcast_completion()
returns trigger language plpgsql security definer set search_path = public as $$
declare r completions; cnt int; ev text;
begin
  if tg_op = 'INSERT' then r := new; ev := 'TASK_COMPLETED';
  else r := old; ev := 'TASK_UNCOMPLETED'; end if;
  select completion_count into cnt from assignment_stats where assignment_id = r.assignment_id;
  perform realtime.send(jsonb_build_object('assignmentId', r.assignment_id, 'count', cnt),
                        'STATS_UPDATED', 'class:' || r.class_id::text, true);
  perform realtime.send(to_jsonb(r), ev, 'class:' || r.class_id::text || ':teacher', true);
  perform realtime.send(to_jsonb(r), ev, 'user:' || r.user_id::text, true);
  return null;
end $$;
-- runs after completions_ac (trigger names fire alphabetically: completions_ac < completions_bc)
create trigger completions_bc after insert or delete on public.completions
  for each row execute function public.broadcast_completion();

-- Subjects / timetable -> class channel (clients refetch)
create or replace function public.broadcast_class_refetch()
returns trigger language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if tg_op = 'DELETE' then cid := old.class_id; else cid := new.class_id; end if;
  perform realtime.send(jsonb_build_object('classId', cid),
    case when tg_table_name = 'subjects' then 'SUBJECTS_UPDATED' else 'TIMETABLE_UPDATED' end,
    'class:' || cid::text, true);
  return null;
end $$;
create trigger subjects_broadcast after insert or update or delete on public.subjects
  for each row execute function public.broadcast_class_refetch();
create trigger slots_broadcast after insert or update or delete on public.timetable_slots
  for each row execute function public.broadcast_class_refetch();
create trigger bells_broadcast after insert or update or delete on public.bell_periods
  for each row execute function public.broadcast_class_refetch();
create trigger ttsettings_broadcast after update on public.timetable_settings
  for each row execute function public.broadcast_class_refetch();
