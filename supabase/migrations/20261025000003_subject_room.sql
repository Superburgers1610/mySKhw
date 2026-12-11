-- A subject's room: optional, shown beside its teacher on the Class page and in the admin panel.
-- Teachers and class reps write it with the rest of the subject (the existing policies cover the new
-- column); the admin functions read and save it too.
set search_path = public, extensions;

alter table public.subjects add column room text check (char_length(room) <= 40);

-- admin_class with the room.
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
        from subjects s where s.class_id = c.id), '[]'))
    from classes c where c.id = p_class);
end $$;

-- admin_save_subjects with the room: [{id, name, color, teacherName, room}].
create or replace function public.admin_save_subjects(p_class uuid, p_subjects jsonb, p_move_to uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare kept uuid[] := array(select (x ->> 'id')::uuid from jsonb_array_elements(coalesce(p_subjects, '[]')) x);
begin
  perform admin_only();
  if not exists (select 1 from classes where id = p_class) then
    raise exception 'noClass' using errcode = 'P0001';
  end if;
  if p_move_to is not null and not (p_move_to = any (kept)
     and exists (select 1 from subjects where id = p_move_to and class_id = p_class)) then
    raise exception 'badTarget' using errcode = 'P0001';
  end if;
  if p_move_to is null and exists (
       select 1 from assignments a join subjects s on s.id = a.subject_id
       where s.class_id = p_class and not (s.id = any (kept)) and a.type not in ('EVENT', 'ANNOUNCEMENT')) then
    raise exception 'subjectInUse' using errcode = 'P0001';
  end if;
  update assignments a set subject_id = p_move_to
    from subjects s where s.id = a.subject_id and s.class_id = p_class and not (s.id = any (kept));
  delete from subjects where class_id = p_class and not (id = any (kept));   -- timetable slots cascade
  insert into subjects (id, class_id, name, color, teacher_name, room, sort_order)
  select (x ->> 'id')::uuid, p_class, trim(x ->> 'name'), (x ->> 'color')::public.color_slot,
         nullif(trim(coalesce(x ->> 'teacherName', '')), ''),
         nullif(trim(coalesce(x ->> 'room', '')), ''), (o - 1)::int
  from jsonb_array_elements(coalesce(p_subjects, '[]')) with ordinality t(x, o)
  on conflict (id) do update set name = excluded.name, color = excluded.color,
    teacher_name = excluded.teacher_name, room = excluded.room, sort_order = excluded.sort_order
    where subjects.class_id = excluded.class_id;   -- another class's subject is never touched
  perform admin_note('class.subjects', jsonb_build_object('classId', p_class,
    'class', (select name from classes where id = p_class)));
end $$;
