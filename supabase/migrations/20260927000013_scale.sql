-- Read policies compare class_id against a list of the user's classes, worked out once per query
-- (the (select ...) makes it an init plan), instead of calling is_member() per row. Without it a
-- teacher's completions read scanned a whole school year and hit the statement timeout.
set search_path = public, extensions;

create or replace function public.my_class_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(class_id), '{}') from memberships where user_id = auth.uid()
$$;

create or replace function public.my_teacher_class_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(class_id), '{}') from memberships
  where user_id = auth.uid() and role = 'TEACHER'
$$;

-- Me, my classmates, and whoever asked to co-teach a class I teach.
create or replace function public.visible_profile_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select array_agg(distinct id) from (
    select auth.uid() as id
    union all
    select user_id from memberships where class_id = any (my_class_ids())
    union all
    select user_id from co_teacher_requests where class_id = any (my_teacher_class_ids())
  ) v where id is not null
$$;

revoke execute on function public.my_class_ids(), public.my_teacher_class_ids(),
  public.visible_profile_ids() from public, anon;
grant execute on function public.my_class_ids(), public.my_teacher_class_ids(),
  public.visible_profile_ids() to authenticated;

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = any ((select public.visible_profile_ids())::uuid[]));

drop policy classes_select on public.classes;
create policy classes_select on public.classes for select to authenticated
  using (id = any ((select public.my_class_ids())::uuid[]));

drop policy subjects_select on public.subjects;
create policy subjects_select on public.subjects for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy memberships_select on public.memberships;
create policy memberships_select on public.memberships for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy requests_select on public.co_teacher_requests;
create policy requests_select on public.co_teacher_requests for select to authenticated
  using (user_id = (select auth.uid()) or class_id = any ((select public.my_teacher_class_ids())::uuid[]));

drop policy assignments_select on public.assignments;
create policy assignments_select on public.assignments for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy completions_select on public.completions;
create policy completions_select on public.completions for select to authenticated
  using (user_id = (select auth.uid()) or class_id = any ((select public.my_teacher_class_ids())::uuid[]));

drop policy stats_select on public.assignment_stats;
create policy stats_select on public.assignment_stats for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy tt_settings_select on public.timetable_settings;
create policy tt_settings_select on public.timetable_settings for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy bell_select on public.bell_periods;
create policy bell_select on public.bell_periods for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

drop policy slots_select on public.timetable_slots;
create policy slots_select on public.timetable_slots for select to authenticated
  using (class_id = any ((select public.my_class_ids())::uuid[]));

create index if not exists assignment_stats_class_idx on public.assignment_stats (class_id);

-- Reminder candidates: only rows that could send in the window, a safe superset (48k open items
-- in 15 days for one school exceeded the 1,000-row cap). domain/reminders.ts makes every exact decision:
--   a rule's send time (due - offset) is in [p_from, p_to), or up to a day earlier for users whose
--   quiet hours end in the window (a held send goes out when they end);
--   items due on the day of a daily summary that falls in the window.
create or replace function public.local_time_in(p_time time, p_from timestamptz, p_to timestamptz)
returns boolean language sql immutable as $$
  select p_time is not null and exists (
    select 1 from unnest(array[(p_from at time zone 'Asia/Bangkok')::date,
                               (p_to at time zone 'Asia/Bangkok')::date]) d
    where ((d + p_time) at time zone 'Asia/Bangkok') >= p_from
      and ((d + p_time) at time zone 'Asia/Bangkok') < p_to)
$$;

revoke execute on function public.local_time_in(time, timestamptz, timestamptz) from public, anon;

drop function public.reminder_candidates(date, date);
create function public.reminder_candidates(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, assignment_id uuid, title text, type public.item_type, due_on date, due_time time)
language sql stable security definer set search_path = public as $$
  select m.user_id, a.id, a.title, a.type, d.due_on, d.due_time
  from notification_settings s
  join memberships m on m.user_id = s.user_id and m.role <> 'TEACHER'
  join classes c on c.id = m.class_id and not c.archived
  join assignments a on a.class_id = m.class_id and a.deleted_at is null and a.type <> 'ANNOUNCEMENT'
  left join personal_overrides o on o.assignment_id = a.id and o.user_id = m.user_id and a.type <> 'EVENT'
  cross join lateral (select coalesce(o.due_on, a.due_on) as due_on,
                             case when o.user_id is null then a.due_time else o.due_time end as due_time) d
  where s.enabled
    -- 14 days is the longest offset; this keeps the index on (class_id, due_on) useful.
    and d.due_on between (p_from at time zone 'Asia/Bangkok')::date - 1
                     and (p_to at time zone 'Asia/Bangkok')::date + 15
    and not exists (select 1 from completions x where x.assignment_id = a.id and x.user_id = m.user_id)
    and (
      exists (select 1 from notification_rules r
              where r.user_id = s.user_id and r.item_type = a.type
                and ((d.due_on + coalesce(d.due_time, '08:00')) at time zone 'Asia/Bangkok')
                    - make_interval(mins => r.offset_min)
                    between p_from - case when public.local_time_in(s.quiet_to, p_from, p_to)
                                          then interval '1 day' else interval '0' end
                        and p_to)
      or (public.local_time_in(s.daily_summary_at, p_from, p_to)
          and d.due_on in ((p_from at time zone 'Asia/Bangkok')::date, (p_to at time zone 'Asia/Bangkok')::date)))
$$;
revoke execute on function public.reminder_candidates(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.reminder_candidates(timestamptz, timestamptz) to service_role;
