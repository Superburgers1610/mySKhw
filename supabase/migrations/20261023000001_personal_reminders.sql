-- Personal tasks get reminders too. They follow the Homework times (Settings calls that row
-- "Homework and personal tasks") and count in the daily summary. `personal` tells the job to open
-- the hub: a personal task has no item link.
drop function public.reminder_candidates(timestamptz, timestamptz);
create function public.reminder_candidates(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, assignment_id uuid, title text, type public.item_type, due_on date,
               due_time time, personal boolean)
language sql stable security definer set search_path = public as $$
  with item as (
    select m.user_id, a.id, a.title, a.type, d.due_on, d.due_time, false as personal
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
    union all
    select p.user_id, p.id, p.title, 'HOMEWORK', p.due_on, p.due_time, true
    from notification_settings s
    join personal_tasks p on p.user_id = s.user_id and p.completed_at is null
    where s.enabled
      and p.due_on between (p_from at time zone 'Asia/Bangkok')::date - 1
                       and (p_to at time zone 'Asia/Bangkok')::date + 15
  )
  select i.* from item i
  join notification_settings s on s.user_id = i.user_id
  where exists (select 1 from notification_rules r
                where r.user_id = s.user_id and r.item_type = i.type
                  and ((i.due_on + coalesce(i.due_time, '08:00')) at time zone 'Asia/Bangkok')
                      - make_interval(mins => r.offset_min)
                      between p_from - case when public.local_time_in(s.quiet_to, p_from, p_to)
                                            then interval '1 day' else interval '0' end
                          and p_to)
     or (public.local_time_in(s.daily_summary_at, p_from, p_to)
         and i.due_on in ((p_from at time zone 'Asia/Bangkok')::date, (p_to at time zone 'Asia/Bangkok')::date))
$$;
revoke execute on function public.reminder_candidates(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.reminder_candidates(timestamptz, timestamptz) to service_role;
