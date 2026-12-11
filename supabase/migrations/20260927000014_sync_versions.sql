-- Change stamps let the app ask "did anything change?" and reload only then, instead of holding
-- a realtime connection. One stamp per class (items, subjects, timetable, members, requests, class
-- edits) and one per user (their own check-offs, tasks and overrides, from another device).
-- Classmates' check-offs don't stamp the class: counts refresh on their own.
set search_path = public, extensions;

create table public.sync_versions (   -- id is a class id or a user id
  id          uuid primary key,
  changed_at  timestamptz not null default now()
);
alter table public.sync_versions enable row level security;
create policy sync_versions_select on public.sync_versions for select to authenticated
  using (id = (select auth.uid()) or id = any ((select public.my_class_ids())::uuid[]));
revoke all on public.sync_versions from anon, authenticated;
grant select on public.sync_versions to authenticated;

create or replace function public.bump_sync_version()
returns trigger language plpgsql security definer set search_path = public as $$
-- jsonb, because the tables don't share columns (classes has no class_id).
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
declare k uuid;
begin
  k := case
    when tg_table_name = 'classes' then r ->> 'id'
    when tg_table_name in ('completions', 'personal_tasks', 'personal_overrides') then r ->> 'user_id'
    else r ->> 'class_id' end;
  insert into sync_versions values (k, now()) on conflict (id) do update set changed_at = now();
  -- A member joining or leaving also changes their own list of classes.
  if tg_table_name = 'memberships' then
    insert into sync_versions values ((r ->> 'user_id')::uuid, now())
      on conflict (id) do update set changed_at = now();
  end if;
  return null;
end $$;

create trigger assignments_sync after insert or update on public.assignments
  for each row execute function public.bump_sync_version();
create trigger subjects_sync after insert or update or delete on public.subjects
  for each row execute function public.bump_sync_version();
create trigger slots_sync after insert or update or delete on public.timetable_slots
  for each row execute function public.bump_sync_version();
create trigger bells_sync after insert or update or delete on public.bell_periods
  for each row execute function public.bump_sync_version();
create trigger ttsettings_sync after update on public.timetable_settings
  for each row execute function public.bump_sync_version();
create trigger memberships_sync after insert or update or delete on public.memberships
  for each row execute function public.bump_sync_version();
create trigger requests_sync after insert or delete on public.co_teacher_requests
  for each row execute function public.bump_sync_version();
create trigger classes_sync after update on public.classes
  for each row execute function public.bump_sync_version();
create trigger completions_sync after insert or delete on public.completions
  for each row execute function public.bump_sync_version();
create trigger personal_tasks_sync after insert or update or delete on public.personal_tasks
  for each row execute function public.bump_sync_version();
create trigger overrides_sync after insert or update or delete on public.personal_overrides
  for each row execute function public.bump_sync_version();

-- Snapshots load items from the last 30 days; counts and completions join on the item's date.
create index if not exists assignments_due_idx on public.assignments (due_on) where deleted_at is null;
