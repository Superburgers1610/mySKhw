-- Lunch is a period, and which one differs by day: sometimes the 4th, sometimes the 5th. Periods are
-- numbered straight through (lunch included); timetable_settings.lunch maps a day of the week to its
-- lunch period ({"1": 4, "3": 5}); a day without an entry has none.
alter table public.timetable_settings add column lunch jsonb not null default '{}'::jsonb;

-- New classes: periods 1 to 9 of 50 minutes from 08:30, lunch the 4th on weekdays (teachers move
-- it per day). Existing classes keep their bells.
create or replace function public.create_class(p_name text, p_school_year text, p_subjects jsonb)
returns public.classes language plpgsql security definer set search_path = public as $$
declare c classes; s jsonb; i int := 0;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_staff_email((select email from auth.users where id = auth.uid())) then
    raise exception 'Only school staff can create classes.' using errcode = 'P0403';
  end if;
  insert into classes (name, school_year, code, created_by)
  values (trim(p_name), nullif(trim(p_school_year), ''), gen_class_code(), auth.uid())
  returning * into c;
  insert into memberships (class_id, user_id, role) values (c.id, auth.uid(), 'TEACHER');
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
