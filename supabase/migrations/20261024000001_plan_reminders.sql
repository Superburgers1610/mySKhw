-- A push when a planned block starts. On for anyone with notifications on; Settings -> Notifications
-- can turn it off. Done work and quiet hours send nothing (a block that starts during quiet hours
-- has no later moment worth a ping).
set search_path = public, extensions;

alter table public.notification_settings add column plan_starts boolean not null default true;

-- save_notification_prefs takes the switch; null (a client that doesn't send it) keeps what's saved.
drop function public.save_notification_prefs(boolean, time, time, time, uuid[], text, jsonb);
create function public.save_notification_prefs(
  p_enabled boolean, p_daily_at time, p_quiet_from time, p_quiet_to time,
  p_muted uuid[], p_locale text, p_rules jsonb, p_plan_starts boolean default null)
returns void language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  update profiles set locale = p_locale where id = me;
  insert into notification_settings
    (user_id, enabled, daily_summary_at, quiet_from, quiet_to, muted_classes, plan_starts, updated_at)
  values (me, p_enabled, p_daily_at, p_quiet_from, p_quiet_to, coalesce(p_muted, '{}'),
          coalesce(p_plan_starts, true), now())
  on conflict (user_id) do update set enabled = excluded.enabled,
    daily_summary_at = excluded.daily_summary_at, quiet_from = excluded.quiet_from,
    quiet_to = excluded.quiet_to, muted_classes = excluded.muted_classes,
    plan_starts = coalesce(p_plan_starts, notification_settings.plan_starts), updated_at = now();
  delete from notification_rules where user_id = me;
  insert into notification_rules (user_id, item_type, offset_min)
  select distinct me, (r ->> 'type')::item_type, (r ->> 'offset')::int
  from jsonb_array_elements(coalesce(p_rules, '[]')) r;
end $$;
revoke execute on function public.save_notification_prefs(boolean, time, time, time, uuid[], text, jsonb, boolean)
  from public, anon;
grant execute on function public.save_notification_prefs(boolean, time, time, time, uuid[], text, jsonb, boolean)
  to authenticated;

-- Blocks starting in [p_from, p_to), for the reminders job: open work only, class work only while
-- the user is still a student in that (unarchived) class.
create index plan_blocks_day_idx on public.plan_blocks (day, start_min);
create function public.plan_start_candidates(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, block_id uuid, day date, start_min smallint, title text,
               assignment_id uuid)
language sql stable security definer set search_path = public as $$
  select b.user_id, b.id, b.day, b.start_min, coalesce(a.title, p.title), b.assignment_id
  from plan_blocks b
  join notification_settings s on s.user_id = b.user_id and s.enabled and s.plan_starts
  left join assignments a on a.id = b.assignment_id and a.deleted_at is null
    and exists (select 1 from memberships m join classes c on c.id = m.class_id and not c.archived
                where m.class_id = a.class_id and m.user_id = b.user_id and m.role <> 'TEACHER')
    and not exists (select 1 from completions x where x.assignment_id = a.id and x.user_id = b.user_id)
  left join personal_tasks p on p.id = b.task_id and p.completed_at is null
  where b.day between (p_from at time zone 'Asia/Bangkok')::date and (p_to at time zone 'Asia/Bangkok')::date
    and (b.day + make_interval(mins => b.start_min)) at time zone 'Asia/Bangkok' >= p_from
    and (b.day + make_interval(mins => b.start_min)) at time zone 'Asia/Bangkok' < p_to
    and coalesce(a.id, p.id) is not null
$$;
revoke execute on function public.plan_start_candidates(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.plan_start_candidates(timestamptz, timestamptz) to service_role;
