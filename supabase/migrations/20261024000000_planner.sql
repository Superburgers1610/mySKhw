-- Planner: time a user sets aside on a day for one of their class tasks or personal tasks.
-- Private to its owner, like personal tasks; one item can have blocks on several days. Times are
-- minutes from local midnight (one school, Asia/Bangkok), in steps of 15.
-- Old blocks are kept (a few rows a day per student). Prune them in the housekeeping job if the
-- table ever matters for the Free plan's size.
set search_path = public, extensions;

create table public.plan_blocks (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  assignment_id  uuid references public.assignments (id) on delete cascade,
  task_id        uuid references public.personal_tasks (id) on delete cascade,
  day            date not null,
  start_min      smallint not null check (start_min between 0 and 1425 and start_min % 15 = 0),
  minutes        smallint not null check (minutes >= 15 and minutes % 15 = 0),
  check (num_nonnulls(assignment_id, task_id) = 1),
  check (start_min + minutes <= 1440)
);
create index plan_blocks_user_idx on public.plan_blocks (user_id, day);

alter table public.plan_blocks enable row level security;
revoke all on public.plan_blocks from anon;
-- Only the owner, and only work they could check off themselves (as personal due dates): a class
-- task in a class where they're a student or manager, or their own personal task.
create policy plan_blocks_all on public.plan_blocks for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (
    exists (
      select 1 from public.assignments a
      where a.id = assignment_id
        and public.my_role(a.class_id) in ('STUDENT', 'STUDENT_MANAGER')
        and a.type not in ('EVENT', 'ANNOUNCEMENT'))
    or exists (
      select 1 from public.personal_tasks p
      where p.id = task_id and p.user_id = (select auth.uid()))));

-- The user's other devices pick it up: their sync stamp and, where they listen, a REFETCH on
-- their own channel.
create or replace function public.bump_sync_version()
returns trigger language plpgsql security definer set search_path = public as $$
-- jsonb, because the tables don't share columns (classes has no class_id).
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
declare k uuid;
begin
  k := case
    when tg_table_name = 'classes' then r ->> 'id'
    when tg_table_name in ('completions', 'personal_tasks', 'personal_overrides', 'plan_blocks')
      then r ->> 'user_id'
    else r ->> 'class_id' end;
  insert into sync_versions values (k, now()) on conflict (id) do update set changed_at = now();
  -- A member joining or leaving also changes their own list of classes.
  if tg_table_name = 'memberships' then
    insert into sync_versions values ((r ->> 'user_id')::uuid, now())
      on conflict (id) do update set changed_at = now();
  end if;
  return null;
end $$;

create trigger plan_blocks_sync after insert or update or delete on public.plan_blocks
  for each row execute function public.bump_sync_version();
create trigger plan_blocks_refetch after insert or update or delete on public.plan_blocks
  for each row execute function public.broadcast_refetch();
