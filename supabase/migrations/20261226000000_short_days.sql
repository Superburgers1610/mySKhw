-- timetable_settings.short_days: the dates a class runs 40-minute periods, such as event days. The app
-- works out those days' bell times, so bell_periods keeps the regular ones.
set search_path = public, extensions;

alter table public.timetable_settings
  add column short_days date[] not null default '{}',
  add constraint short_days_shape
    check (cardinality(short_days) <= 60 and array_position(short_days, null) is null);

-- save_timetable with short_days in p_settings: ["2026-12-30", ...]. Settings without the key (an open
-- tab running an older app) leave the class's short days as they are.
create or replace function public.save_timetable(p_class uuid, p_slots jsonb, p_bells jsonb, p_settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  by_admin boolean := not can_manage(p_class);
  new_short date[];
begin
  if by_admin and not is_school_admin() then
    raise exception 'forbidden' using errcode = 'P0403';
  end if;
  if p_settings ? 'short_days' then
    select coalesce(array_agg(distinct x.d::date), '{}') into new_short
    from jsonb_array_elements_text(p_settings -> 'short_days') as x(d);
  end if;
  insert into timetable_settings as ts (class_id, include_saturday, include_sunday, lunch, short_days)
  values (p_class, coalesce((p_settings ->> 'include_saturday')::boolean, false),
          coalesce((p_settings ->> 'include_sunday')::boolean, false), coalesce(p_settings -> 'lunch', '{}'),
          coalesce(new_short, '{}'))
  on conflict (class_id) do update set include_saturday = excluded.include_saturday,
    include_sunday = excluded.include_sunday, lunch = excluded.lunch,
    short_days = coalesce(new_short, ts.short_days);
  delete from timetable_slots where class_id = p_class;
  insert into timetable_slots (id, class_id, day_of_week, period_number, subject_id, room)
  select coalesce(x.id, gen_random_uuid()), p_class, x.day_of_week, x.period_number, x.subject_id, x.room
  from jsonb_populate_recordset(null::timetable_slots, coalesce(p_slots, '[]')) x;
  -- The app's bell schedule is the numbered periods only, so it replaces the whole list.
  delete from bell_periods where class_id = p_class;
  insert into bell_periods (class_id, sort_order, period_number, label, starts, ends)
  select p_class, x.sort_order, x.period_number, x.label, x.starts, x.ends
  from jsonb_populate_recordset(null::bell_periods, coalesce(p_bells, '[]')) x;
  if by_admin then
    perform admin_note('class.timetable', jsonb_build_object('classId', p_class,
      'class', (select name from classes where id = p_class)));
  end if;
end $$;
