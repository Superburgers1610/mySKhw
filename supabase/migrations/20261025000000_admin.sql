-- School admins: a few people run the school's classes from /admin without SQL.
-- Access is a Google account on school_admins (by email, so one can be added before their first
-- sign-in). Admins see who is in which class and their role, never completions. Every admin
-- function checks is_school_admin() itself and writes admin_log.
set search_path = public, extensions;

create table public.school_admins (
  email     extensions.citext primary key,
  added_by  text,
  added_at  timestamptz not null default now()
);
-- The first admin is added by hand, once (see the README); admins add the rest in /admin.

-- Placements waiting for someone's first sign-in (class lists). Applied and deleted by
-- apply_placements; someone who already has an account is placed at once instead.
create table public.class_placements (
  email       extensions.citext not null,
  class_id    uuid not null references public.classes (id) on delete cascade,
  role        public.member_role not null,
  make_owner  boolean not null default false,
  placed_by   text,
  created_at  timestamptz not null default now(),
  primary key (email, class_id)
);
create index class_placements_class_idx on public.class_placements (class_id);

create table public.admin_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  actor   text not null,
  action  text not null,
  detail  jsonb not null default '{}'
);
create index admin_log_at_idx on public.admin_log (at desc);

alter table public.school_admins enable row level security;     -- server/admin functions only
alter table public.class_placements enable row level security;
alter table public.admin_log enable row level security;
revoke all on public.school_admins, public.class_placements, public.admin_log from anon, authenticated;

-- ---------- who is an admin ----------
create or replace function public.my_email()
returns text language sql stable security definer set search_path = public as $$
  select email from auth.users where id = auth.uid()
$$;

create or replace function public.is_school_admin()
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from school_admins where email = my_email()::citext)
$$;

-- The signed-in user's own admin flag, so the app can show the Admin link.
create or replace function public.am_i_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select is_school_admin()
$$;

create or replace function public.admin_only()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not is_school_admin() then raise exception 'forbidden' using errcode = 'P0403'; end if;
end $$;

create or replace function public.admin_note(p_action text, p_detail jsonb)
returns void language sql security definer set search_path = public as $$
  insert into admin_log (actor, action, detail) values (my_email(), p_action, p_detail)
$$;

-- Admins may sign in from outside the school's domains (the support Gmail); nobody else may.
create or replace function public.enforce_school_domain()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare dom text := lower(split_part(new.email, '@', 2));
begin
  if not exists (select 1 from app_config where dom = any (allowed_domains))
     and not exists (select 1 from school_admins where email = new.email::citext) then
    raise exception 'Please sign in with your school Google account.' using errcode = 'P0403';
  end if;
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google'
     and not coalesce((select allow_password_signups from app_config), false) then
    raise exception 'Please sign in with your school Google account.' using errcode = 'P0403';
  end if;
  return new;
end $$;

-- ---------- classes: one setup for teachers and admins ----------
-- create_class's body with the owner as a parameter: an admin's class starts empty, with no owner,
-- until someone is placed in it.
create or replace function public.setup_class(p_name text, p_school_year text, p_subjects jsonb, p_owner uuid)
returns public.classes language plpgsql security definer set search_path = public as $$
declare c classes; s jsonb; i int := 0;
begin
  insert into classes (name, school_year, code, created_by)
  values (trim(p_name), nullif(trim(p_school_year), ''), gen_class_code(), p_owner)
  returning * into c;
  if p_owner is not null then
    insert into memberships (class_id, user_id, role) values (c.id, p_owner, 'TEACHER');
  end if;
  insert into timetable_settings (class_id, lunch)
  values (c.id, '{"1": 4, "2": 4, "3": 4, "4": 4, "5": 4}'::jsonb);
  for s in select * from jsonb_array_elements(coalesce(p_subjects, '[]')) loop
    insert into subjects (class_id, name, color, sort_order)
    values (c.id, trim(s ->> 'name'), coalesce(s ->> 'color', 'neutral'), i);
    i := i + 1;
  end loop;
  insert into bell_periods (class_id, sort_order, period_number, label, starts, ends) values
    (c.id, 1, 1, null, '08:30', '09:20'), (c.id, 2, 2, null, '09:20', '10:10'),
    (c.id, 3, 3, null, '10:10', '11:00'), (c.id, 4, 4, null, '11:00', '11:50'),
    (c.id, 5, 5, null, '11:50', '12:40'), (c.id, 6, 6, null, '12:40', '13:30'),
    (c.id, 7, 7, null, '13:30', '14:20'), (c.id, 8, 8, null, '14:20', '15:10'),
    (c.id, 9, 9, null, '15:10', '16:00');
  return c;
end $$;

create or replace function public.create_class(p_name text, p_school_year text, p_subjects jsonb)
returns public.classes language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_staff_email(my_email()) then
    raise exception 'Only school staff can create classes.' using errcode = 'P0403';
  end if;
  return setup_class(p_name, p_school_year, p_subjects, auth.uid());
end $$;

-- ---------- placing people ----------
-- Waiting placements become memberships. At first sign-up (handle_new_user) a placement makes its
-- person the owner only if the class has none by then.
create or replace function public.apply_placements(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare p class_placements;
begin
  for p in delete from class_placements where email = p_email::citext returning * loop
    insert into memberships (class_id, user_id, role) values (p.class_id, p_user, p.role)
    on conflict (class_id, user_id) do update set role = excluded.role;
    if p.make_owner then
      update classes set created_by = p_user where id = p.class_id and created_by is null;
    end if;
  end loop;
end $$;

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
  perform apply_placements(new.id, new.email);   -- class lists
  return new;
end $$;

-- One person into one class. Teachers must be staff and students must not be (as join_class
-- decides); the address must be one that can sign in. Someone with an account is placed at once
-- (and made owner if asked); anyone else waits in class_placements.
-- Returns 'added' | 'updated' | 'pending' | 'notStaff' | 'staffAsStudent' | 'badDomain' | 'noClass'.
create or replace function public.place_person(p_email text, p_class uuid, p_role public.member_role, p_owner boolean)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare e text := lower(trim(p_email)); uid uuid; existed boolean; teacher boolean := p_role = 'TEACHER' or p_owner;
begin
  if not exists (select 1 from classes where id = p_class) then return 'noClass'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     or not exists (select 1 from app_config where split_part(e, '@', 2) = any (allowed_domains)) then
    return 'badDomain';
  end if;
  if teacher and not is_staff_email(e) then return 'notStaff'; end if;
  if not teacher and is_staff_email(e) then return 'staffAsStudent'; end if;
  select id into uid from auth.users where lower(email) = e;
  if uid is null then
    insert into class_placements (email, class_id, role, make_owner, placed_by)
    values (e, p_class, case when teacher then 'TEACHER' else p_role end, coalesce(p_owner, false), my_email())
    on conflict (email, class_id) do update set role = excluded.role, make_owner = excluded.make_owner,
      placed_by = excluded.placed_by, created_at = now();
    return 'pending';
  end if;
  existed := exists (select 1 from memberships where class_id = p_class and user_id = uid);
  if not teacher and exists (select 1 from classes where id = p_class and created_by = uid) then
    return 'notStaff';   -- the owner stays a teacher
  end if;
  insert into memberships (class_id, user_id, role)
  values (p_class, uid, case when teacher then 'TEACHER' else p_role end)
  on conflict (class_id, user_id) do update set role = excluded.role;
  if p_owner then update classes set created_by = uid where id = p_class; end if;
  delete from co_teacher_requests where class_id = p_class and user_id = uid;
  return case when existed then 'updated' else 'added' end;
end $$;

-- ---------- admin: reads (structure only, never completions) ----------
create or replace function public.admin_classes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_only();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'schoolYear', c.school_year, 'code', c.code, 'archived', c.archived,
      'ownerName', o.full_name,
      'students', (select count(*) from memberships m where m.class_id = c.id and m.role = 'STUDENT'),
      'managers', (select count(*) from memberships m where m.class_id = c.id and m.role = 'STUDENT_MANAGER'),
      'teachers', (select count(*) from memberships m where m.class_id = c.id and m.role = 'TEACHER'),
      'pending', (select count(*) from class_placements p where p.class_id = c.id))
      order by c.archived, c.name)
    from classes c left join profiles o on o.id = c.created_by), '[]');
end $$;

create or replace function public.admin_class(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_only();
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'schoolYear', c.school_year, 'code', c.code, 'archived', c.archived,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'userId', m.user_id, 'name', p.full_name, 'email', u.email, 'role', m.role,
          'owner', m.user_id = c.created_by) order by m.role desc, p.full_name)
        from memberships m join profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
        where m.class_id = c.id), '[]'),
      'pending', coalesce((
        select jsonb_agg(jsonb_build_object('email', pl.email, 'role', pl.role, 'owner', pl.make_owner)
          order by pl.role desc, pl.email)
        from class_placements pl where pl.class_id = c.id), '[]'))
    from classes c where c.id = p_class);
end $$;

-- People by name or email, with their classes; waiting placements match by email.
create or replace function public.admin_find_people(p_query text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := '%' || replace(replace(lower(trim(p_query)), '%', ''), '_', '\_') || '%';
begin
  perform admin_only();
  if char_length(trim(p_query)) < 2 then return jsonb_build_object('people', '[]'::jsonb, 'pending', '[]'::jsonb); end if;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(x order by x ->> 'name') from (
        select jsonb_build_object(
          'userId', p.id, 'name', p.full_name, 'email', u.email, 'staff', is_staff_email(u.email),
          'admin', exists (select 1 from school_admins a where a.email = u.email::extensions.citext),
          'classes', coalesce((
            select jsonb_agg(jsonb_build_object('classId', c.id, 'className', c.name, 'role', m.role,
              'owner', c.created_by = p.id, 'archived', c.archived) order by c.archived, c.name)
            from memberships m join classes c on c.id = m.class_id where m.user_id = p.id), '[]')) x
        from profiles p join auth.users u on u.id = p.id
        where lower(p.full_name) like q or lower(u.email) like q
        limit 50) s), '[]'),
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('email', pl.email, 'classId', c.id, 'className', c.name,
        'role', pl.role, 'owner', pl.make_owner) order by pl.email, c.name)
      from class_placements pl join classes c on c.id = pl.class_id
      where lower(pl.email::text) like q), '[]'));
end $$;

create or replace function public.admin_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_only();
  return jsonb_build_object(
    'domains', coalesce((select to_jsonb(allowed_domains) from app_config), '[]'),
    'staffPattern', (select staff_email_pattern from app_config),
    'staff', coalesce((select jsonb_agg(email order by email) from staff_allowlist), '[]'),
    'admins', coalesce((select jsonb_agg(email order by email) from school_admins), '[]'));
end $$;

create or replace function public.admin_log_page(p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_only();
  return coalesce((
    select jsonb_agg(jsonb_build_object('at', l.at, 'actor', l.actor, 'action', l.action, 'detail', l.detail)
      order by l.at desc)
    from (select * from admin_log where p_before is null or at < p_before order by at desc limit 50) l), '[]');
end $$;

-- ---------- admin: classes ----------
create or replace function public.admin_create_class(p_name text, p_school_year text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c classes;
begin
  perform admin_only();
  c := setup_class(p_name, p_school_year, '[]', null);
  perform admin_note('class.create', jsonb_build_object('classId', c.id, 'class', c.name));
  return c.id;
end $$;

create or replace function public.admin_update_class(p_class uuid, p_name text, p_school_year text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_only();
  update classes set name = trim(p_name), school_year = nullif(trim(p_school_year), '') where id = p_class;
  perform admin_note('class.update', jsonb_build_object('classId', p_class, 'class', trim(p_name)));
end $$;

create or replace function public.admin_set_archived(p_class uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_only();
  update classes set archived = p_archived where id = p_class;
  perform admin_note(case when p_archived then 'class.archive' else 'class.restore' end,
    jsonb_build_object('classId', p_class, 'class', (select name from classes where id = p_class)));
end $$;

create or replace function public.admin_regenerate_code(p_class uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text := gen_class_code();
begin
  perform admin_only();
  update classes set code = c where id = p_class;
  perform admin_note('class.code', jsonb_build_object('classId', p_class, 'class', (select name from classes where id = p_class)));
  return c;
end $$;

-- The new owner must already teach the class.
create or replace function public.admin_set_owner(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_only();
  if not exists (select 1 from memberships where class_id = p_class and user_id = p_user and role = 'TEACHER') then
    raise exception 'notTeacher' using errcode = 'P0001';
  end if;
  update classes set created_by = p_user where id = p_class;
  perform admin_note('class.owner', jsonb_build_object('classId', p_class,
    'class', (select name from classes where id = p_class), 'email', (select email from auth.users where id = p_user)));
end $$;

-- ---------- admin: people ----------
create or replace function public.admin_place(p_email text, p_class uuid, p_role public.member_role, p_owner boolean)
returns text language plpgsql security definer set search_path = public as $$
declare r text;
begin
  perform admin_only();
  r := place_person(p_email, p_class, p_role, coalesce(p_owner, false));
  if r in ('added', 'updated', 'pending') then
    perform admin_note('person.place', jsonb_build_object('classId', p_class,
      'class', (select name from classes where id = p_class), 'email', lower(trim(p_email)),
      'role', p_role, 'owner', coalesce(p_owner, false), 'result', r));
  end if;
  return r;
end $$;

-- A class list: [{email, classId, role, owner}] -> [{email, classId, result}], logged once.
create or replace function public.admin_place_many(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare row jsonb; out jsonb := '[]'; r text; placed int := 0;
begin
  perform admin_only();
  for row in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    r := place_person(row ->> 'email', (row ->> 'classId')::uuid, (row ->> 'role')::member_role,
      coalesce((row ->> 'owner')::boolean, false));
    if r in ('added', 'updated', 'pending') then placed := placed + 1; end if;
    out := out || jsonb_build_object('email', row ->> 'email', 'classId', row ->> 'classId', 'result', r);
  end loop;
  perform admin_note('person.import', jsonb_build_object('rows', jsonb_array_length(coalesce(p_rows, '[]')), 'placed', placed));
  return out;
end $$;

create or replace function public.admin_remove_member(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform admin_only();
  update classes set created_by = null where id = p_class and created_by = p_user;
  delete from memberships where class_id = p_class and user_id = p_user;
  perform admin_note('person.remove', jsonb_build_object('classId', p_class,
    'class', (select name from classes where id = p_class), 'email', (select email from auth.users where id = p_user)));
end $$;

create or replace function public.admin_cancel_placement(p_email text, p_class uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  perform admin_only();
  delete from class_placements where email = lower(trim(p_email))::citext and class_id = p_class;
  perform admin_note('person.cancel', jsonb_build_object('classId', p_class,
    'class', (select name from classes where id = p_class), 'email', lower(trim(p_email))));
end $$;

-- ---------- admin: school settings ----------
create or replace function public.admin_set_admin(p_email text, p_on boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare e text := lower(trim(p_email));
begin
  perform admin_only();
  if p_on then
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'badEmail' using errcode = 'P0001'; end if;
    insert into school_admins (email, added_by) values (e, my_email()) on conflict do nothing;
  else
    if (select count(*) from school_admins where email <> e::citext) = 0 then
      raise exception 'lastAdmin' using errcode = 'P0001';
    end if;
    delete from school_admins where email = e::citext;
  end if;
  perform admin_note(case when p_on then 'admin.add' else 'admin.remove' end, jsonb_build_object('email', e));
end $$;

create or replace function public.admin_set_staff(p_email text, p_on boolean)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare e text := lower(trim(p_email));
begin
  perform admin_only();
  if p_on then
    if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'badEmail' using errcode = 'P0001'; end if;
    insert into staff_allowlist (email, added_by) values (e, my_email()) on conflict do nothing;
  else
    delete from staff_allowlist where email = e::citext;
  end if;
  perform admin_note(case when p_on then 'staff.add' else 'staff.remove' end, jsonb_build_object('email', e));
end $$;

-- Who counts as staff by address (e.g. '@sk\.ac\.th$'); empty clears it.
create or replace function public.admin_set_staff_pattern(p_pattern text)
returns void language plpgsql security definer set search_path = public as $$
declare pat text := nullif(trim(p_pattern), '');
begin
  perform admin_only();
  begin
    perform 'x' ~* pat;
  exception when others then
    raise exception 'badPattern' using errcode = 'P0001';
  end;
  update app_config set staff_email_pattern = pat, updated_at = now();
  perform admin_note('settings.staffPattern', jsonb_build_object('pattern', pat));
end $$;

-- The domains people may sign in from. Never empty (admins could still sign in, nobody else).
create or replace function public.admin_set_domains(p_domains text[])
returns void language plpgsql security definer set search_path = public as $$
declare d text[] := (select coalesce(array_agg(distinct x), '{}') from (
  select lower(trim(both '@ ' from unnest(p_domains))) x) s where x ~ '^[a-z0-9.-]+\.[a-z]{2,}$');
begin
  perform admin_only();
  if cardinality(d) = 0 then raise exception 'noDomains' using errcode = 'P0001'; end if;
  insert into app_config (allowed_domains) values (d)
    on conflict (id) do update set allowed_domains = excluded.allowed_domains, updated_at = now();
  perform admin_note('settings.domains', jsonb_build_object('domains', to_jsonb(d)));
end $$;

-- Only the RPCs are callable; the helpers stay internal (default privileges revoke the rest).
grant execute on function
  public.am_i_admin(),
  public.admin_classes(),
  public.admin_class(uuid),
  public.admin_find_people(text),
  public.admin_settings(),
  public.admin_log_page(timestamptz),
  public.admin_create_class(text, text),
  public.admin_update_class(uuid, text, text),
  public.admin_set_archived(uuid, boolean),
  public.admin_regenerate_code(uuid),
  public.admin_set_owner(uuid, uuid),
  public.admin_place(text, uuid, public.member_role, boolean),
  public.admin_place_many(jsonb),
  public.admin_remove_member(uuid, uuid),
  public.admin_cancel_placement(text, uuid),
  public.admin_set_admin(text, boolean),
  public.admin_set_staff(text, boolean),
  public.admin_set_staff_pattern(text),
  public.admin_set_domains(text[])
to authenticated;
