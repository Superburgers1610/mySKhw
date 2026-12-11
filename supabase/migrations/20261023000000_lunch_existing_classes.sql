-- Moves classes that still have the first default bells onto the school's day. Those classes were
-- made before create_class set the new bells, so they had periods 1-8 from 08:00, lunch as a separate
-- break, and no lunch period. Classes still on those bells (a teacher who edited Bell times keeps
-- theirs) get periods 1-9 of 50 minutes from 08:30 with lunch the 4th on weekdays, and their periods
-- 4-8 move to 5-9, so every subject keeps its place in the day and none lands on lunch. Teachers move
-- lunch per day in the timetable.
create temporary table old_bells as
select class_id from public.bell_periods
where period_number is not null
group by class_id
having string_agg(period_number || '@' || to_char(starts, 'HH24:MI'), ',' order by starts)
  = '1@08:00,2@08:50,3@09:40,4@10:30,5@12:20,6@13:10,7@14:00,8@14:50';

-- Two steps, so no period passes through a number another one still holds.
update public.timetable_slots set period_number = period_number + 100
where class_id in (select class_id from old_bells) and period_number >= 4;
update public.timetable_slots set period_number = period_number - 99
where class_id in (select class_id from old_bells) and period_number >= 100;

delete from public.bell_periods where class_id in (select class_id from old_bells);
insert into public.bell_periods (class_id, sort_order, period_number, starts, ends)
select o.class_id, n, n, time '08:30' + (n - 1) * interval '50 minutes',
  time '08:30' + n * interval '50 minutes'
from old_bells o cross join generate_series(1, 9) n;

-- A lunch already set moves with its period.
update public.timetable_settings s set lunch = case
  when lunch = '{}'::jsonb then '{"1": 4, "2": 4, "3": 4, "4": 4, "5": 4}'::jsonb
  else (select jsonb_object_agg(key, case when value::int >= 4 then value::int + 1 else value::int end)
        from jsonb_each_text(s.lunch)) end
where class_id in (select class_id from old_bells);

drop table old_bells;
