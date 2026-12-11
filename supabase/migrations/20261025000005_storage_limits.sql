-- Storage limits. The Free plan has 500 MB, and a full database goes read-only for the whole school,
-- so one signed-in account (a student, or a class rep for the class tables) must not grow a table
-- without bound. Each cap sits far above what the app ever writes; a write past it fails like any
-- refused write ("Couldn't save"). Server jobs, seeds and the load test run without a user and are
-- never capped.
set search_path = public, extensions;

-- Rows per owner: trigger argument 1 is the owning column (a uuid), argument 2 the most rows.
-- Moving a row to another owner counts as adding it there. Definer: it counts every row, not just
-- the ones the writer may read.
create or replace function public.cap_rows()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  k text := tg_argv[0];
  owner uuid := (to_jsonb(new) ->> k)::uuid;
  n int;
begin
  if auth.uid() is null
     or (tg_op = 'UPDATE' and owner is not distinct from (to_jsonb(old) ->> k)::uuid) then
    return new;
  end if;
  execute format('select count(*) from %I.%I where %I = $1', tg_table_schema, tg_table_name, k)
    into n using owner;
  if n >= tg_argv[1]::int then
    raise exception 'too many rows in %', tg_table_name using errcode = 'P0413';
  end if;
  return new;
end $$;
revoke execute on function public.cap_rows() from public, anon, authenticated;

-- Reminders: Settings allows 3 per type (15); personal tasks and planned blocks: years of use.
create trigger notification_rules_cap before insert or update on public.notification_rules
  for each row execute function public.cap_rows('user_id', '30');
create trigger personal_tasks_cap before insert or update on public.personal_tasks
  for each row execute function public.cap_rows('user_id', '5000');
create trigger plan_blocks_cap before insert or update on public.plan_blocks
  for each row execute function public.cap_rows('user_id', '5000');
-- A class: about 11 subjects, 9 periods, a slot per period per day.
create trigger subjects_cap before insert or update on public.subjects
  for each row execute function public.cap_rows('class_id', '60');
create trigger bell_periods_cap before insert or update on public.bell_periods
  for each row execute function public.cap_rows('class_id', '30');
create trigger timetable_slots_cap before insert or update on public.timetable_slots
  for each row execute function public.cap_rows('class_id', '300');

-- Items: a class rep posts a few a day; 300 new ones in a class in 24 hours is a script.
create or replace function public.cap_new_items()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (select count(*) from assignments
       where class_id = new.class_id and created_at > now() - interval '1 day') >= 300 then
    raise exception 'too many new items in this class today' using errcode = 'P0413';
  end if;
  return new;
end $$;
revoke execute on function public.cap_new_items() from public, anon, authenticated;
create trigger assignments_cap before insert on public.assignments
  for each row execute function public.cap_new_items();

-- Devices: the newest 10 per account are kept (a browser that resubscribes leaves its old row).
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create or replace function public.trim_push_subscriptions()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from push_subscriptions
  where user_id = new.user_id and id <> new.id
    and id not in (select id from push_subscriptions where user_id = new.user_id and id <> new.id
                   order by created_at desc limit 9);
  return null;
end $$;
revoke execute on function public.trim_push_subscriptions() from public, anon, authenticated;
create trigger push_subscriptions_trim after insert or update of user_id on public.push_subscriptions
  for each row execute function public.trim_push_subscriptions();

-- Limits on free text and lists.
alter table public.profiles add constraint timezone_len check (char_length(timezone) <= 64);
alter table public.classes add constraint timezone_len check (char_length(timezone) <= 64);
alter table public.bell_periods add constraint label_len check (char_length(label) <= 40);
alter table public.timetable_settings
  add constraint lunch_shape check (jsonb_typeof(lunch) = 'object' and length(lunch::text) <= 1000);
alter table public.notification_settings
  add constraint muted_len check (cardinality(muted_classes) <= 100);
