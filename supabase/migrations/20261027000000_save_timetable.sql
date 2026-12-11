-- Saves a class's whole timetable in one transaction, from the class page or /admin.
-- save_timetable writes a class's whole timetable (slots, bells, weekend days and lunch) for its
-- managers and teachers (can_manage), or for a school admin who isn't in the class. One call replaces
-- several requests, which overlapping saves could interleave (bell_periods' (class, order) key). The
-- settings row is written first, so saves of one class wait for each other.
-- admin_class includes the timetable too, since an admin can't read it through row-level security.
set search_path = public, extensions;

-- p_slots: [{id, day_of_week, period_number, subject_id, room}], p_bells: [{sort_order,
-- period_number, starts, ends}], p_settings: {include_saturday, include_sunday, lunch}. Every row
-- goes to p_class whatever it says; a slot's subject must be the class's own (slots_same_class).
create or replace function public.save_timetable(p_class uuid, p_slots jsonb, p_bells jsonb, p_settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare by_admin boolean := not can_manage(p_class);
begin
  if by_admin and not is_school_admin() then
    raise exception 'forbidden' using errcode = 'P0403';
  end if;
  insert into timetable_settings (class_id, include_saturday, include_sunday, lunch)
  values (p_class, coalesce((p_settings ->> 'include_saturday')::boolean, false),
          coalesce((p_settings ->> 'include_sunday')::boolean, false), coalesce(p_settings -> 'lunch', '{}'))
  on conflict (class_id) do update set include_saturday = excluded.include_saturday,
    include_sunday = excluded.include_sunday, lunch = excluded.lunch;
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
revoke execute on function public.save_timetable(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_timetable(uuid, jsonb, jsonb, jsonb) to authenticated;

-- admin_class with the timetable, as the tables' rows (the app's mappers read them).
create or replace function public.admin_class(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_only();
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'schoolYear', c.school_year, 'code', c.code, 'archived', c.archived,
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'userId', m.user_id, 'name', p.full_name, 'email', u.email, 'role', m.role,
          'owner', m.user_id = c.created_by) order by m.role desc, p.full_name)
        from memberships m join profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
        where m.class_id = c.id), '[]'),
      'pending', coalesce((
        select jsonb_agg(jsonb_build_object('email', pl.email, 'role', pl.role, 'owner', pl.make_owner)
          order by pl.role desc, pl.email)
        from class_placements pl where pl.class_id = c.id), '[]'),
      'subjects', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id, 'name', s.name, 'color', s.color, 'teacherName', s.teacher_name,
          'room', s.room, 'sortOrder', s.sort_order,
          'items', (select count(*) from assignments a where a.subject_id = s.id))
          order by s.sort_order, s.name)
        from subjects s where s.class_id = c.id), '[]'),
      'timetable', jsonb_build_object(
        'slots', coalesce((select jsonb_agg(to_jsonb(t)) from timetable_slots t where t.class_id = c.id), '[]'),
        'bells', coalesce((select jsonb_agg(to_jsonb(b) order by b.sort_order)
                           from bell_periods b where b.class_id = c.id), '[]'),
        'settings', (select to_jsonb(ts) from timetable_settings ts where ts.class_id = c.id)))
    from classes c where c.id = p_class);
end $$;
