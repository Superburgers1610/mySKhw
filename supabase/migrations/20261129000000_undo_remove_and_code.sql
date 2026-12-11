-- Undo for "Remove member" and "New code".
--
-- Removing someone deletes their check-offs and own due dates (memberships_after_delete), so an undo
-- has to put those back too. The removal keeps a snapshot for 10 minutes, the life of the Undo toast
-- with room to spare; restore_member puts the member back with the same membership id, role,
-- check-offs (original times) and due dates. Leaving a class on your own keeps no snapshot: only a
-- removal by someone else can be undone.
--
-- regenerate_code keeps the replaced code for 10 minutes, so restore_code can bring back the old
-- printed code if no other class has taken it since. Without that, an undo would make a third code.
--
-- Both tables have row-level security on and no policies: only these functions read them.

create table public.member_removals (
  class_id       uuid not null references public.classes (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  membership_id  uuid not null,
  role           public.member_role not null,
  joined_at      timestamptz not null,
  removed_at     timestamptz not null default now(),
  completions    jsonb not null default '[]',
  overrides      jsonb not null default '[]',
  primary key (class_id, user_id)
);
alter table public.member_removals enable row level security;
revoke all on public.member_removals from anon, authenticated;

create table public.replaced_codes (
  class_id     uuid primary key references public.classes (id) on delete cascade,
  code         char(6) not null,
  replaced_at  timestamptz not null default now()
);
alter table public.replaced_codes enable row level security;
revoke all on public.replaced_codes from anon, authenticated;

-- A restore carries the original user and time; only restore_member sets this flag, and only
-- for its own transaction.
create or replace function public.completions_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select class_id, type, deleted_at, created_at into a from assignments where id = new.assignment_id;
  if a is null or a.deleted_at is not null then raise exception 'assignment not found'; end if;
  if a.type in ('EVENT', 'ANNOUNCEMENT') then raise exception 'this item cannot be completed'; end if;
  new.class_id := a.class_id;
  if coalesce(current_setting('myskhw.restoring', true), '') = 'on' then return new; end if;
  new.user_id := auth.uid();
  if new.completed_at is null or new.completed_at not between a.created_at and now() then
    new.completed_at := now();
  end if;
  return new;
end $$;

create or replace function public.memberships_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from member_removals where removed_at < now() - interval '10 minutes';
  -- Removed by someone else, in the app (not a leave, not an account or class deletion).
  if auth.uid() is not null and auth.uid() <> old.user_id then
    begin
      insert into member_removals
        (class_id, user_id, membership_id, role, joined_at, completions, overrides)
      values (
        old.class_id, old.user_id, old.id, old.role, old.joined_at,
        coalesce((select jsonb_agg(jsonb_build_object('a', assignment_id, 't', completed_at))
                    from completions where class_id = old.class_id and user_id = old.user_id), '[]'),
        coalesce((select jsonb_agg(to_jsonb(po)) from personal_overrides po
                    join assignments a on a.id = po.assignment_id
                   where a.class_id = old.class_id and po.user_id = old.user_id), '[]'))
      on conflict (class_id, user_id) do update set
        membership_id = excluded.membership_id, role = excluded.role,
        joined_at = excluded.joined_at, removed_at = now(),
        completions = excluded.completions, overrides = excluded.overrides;
    exception when foreign_key_violation then
      null; -- the class or the profile is going too: nothing to undo
    end;
  end if;
  delete from completions where class_id = old.class_id and user_id = old.user_id;
  delete from personal_overrides po using assignments a
   where po.assignment_id = a.id and a.class_id = old.class_id and po.user_id = old.user_id;
  return null;
end $$;

-- Undo of a removal: a teacher of the class, within 10 minutes. Only the owner restores a
-- co-teacher (the owner is the only one who can remove one).
create or replace function public.restore_member(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r member_removals;
begin
  if not is_teacher(p_class) then raise exception 'forbidden'; end if;
  select * into r from member_removals
   where class_id = p_class and user_id = p_user and removed_at > now() - interval '10 minutes'
   for update;
  if not found then raise exception 'nothing to restore'; end if;
  if r.role = 'TEACHER' and not is_owner(p_class) then raise exception 'forbidden'; end if;
  delete from member_removals where class_id = p_class and user_id = p_user;
  insert into memberships (id, class_id, user_id, role, joined_at)
  values (r.membership_id, p_class, p_user, r.role, r.joined_at);
  perform set_config('myskhw.restoring', 'on', true);
  insert into completions (assignment_id, user_id, completed_at)
  select (c->>'a')::uuid, p_user, (c->>'t')::timestamptz
    from jsonb_array_elements(r.completions) c
    join assignments a on a.id = (c->>'a')::uuid and a.deleted_at is null
      and a.type not in ('EVENT', 'ANNOUNCEMENT')
  on conflict do nothing;
  perform set_config('myskhw.restoring', '', true);
  insert into personal_overrides
  select o.* from jsonb_populate_recordset(null::personal_overrides, r.overrides) o
    join assignments a on a.id = o.assignment_id
  on conflict do nothing;
end $$;

create or replace function public.regenerate_code(p_class uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_owner(p_class) then raise exception 'forbidden'; end if;
  insert into replaced_codes (class_id, code)
  select id, code from classes where id = p_class
  on conflict (class_id) do update set code = excluded.code, replaced_at = now();
  c := gen_class_code();
  update classes set code = c where id = p_class;
  return c;
end $$;

-- Undo of a new code: the owner, within 10 minutes, if no other class has taken the old one.
-- Returns the class's code afterwards (the old one, or the current one when it can't come back).
create or replace function public.restore_code(p_class uuid)
returns text language plpgsql security definer set search_path = public as $$
declare r replaced_codes; c text;
begin
  if not is_owner(p_class) then raise exception 'forbidden'; end if;
  select * into r from replaced_codes
   where class_id = p_class and replaced_at > now() - interval '10 minutes' for update;
  if not found then raise exception 'nothing to restore'; end if;
  delete from replaced_codes where class_id = p_class;
  if exists (select 1 from classes where code = r.code and id <> p_class) then
    raise exception 'code taken';
  end if;
  update classes set code = r.code where id = p_class returning code into c;
  return c;
end $$;

revoke all on function public.restore_member(uuid, uuid), public.restore_code(uuid) from public, anon;
grant execute on function public.restore_member(uuid, uuid), public.restore_code(uuid) to authenticated;
