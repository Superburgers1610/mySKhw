-- Undo of "Remove member" and "New code".
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create temp table ids (email text primary key, id uuid);
grant select on ids to authenticated, anon;
create function pg_temp.uid(p_email text) returns uuid language sql stable as $$
  select id from ids where email = p_email
$$;
create function pg_temp.act_as(p_email text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(p_email), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.act_as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

delete from public.classes;
delete from auth.users;
insert into app_config (allowed_domains) values ('{school.ac.th}')
  on conflict (id) do update set allowed_domains = excluded.allowed_domains, staff_email_pattern = null,
    allow_password_signups = false;
delete from staff_allowlist;
insert into staff_allowlist (email) values ('alvarez.m@school.ac.th');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
select gen_random_uuid(), e, jsonb_build_object('full_name', n), '{"provider": "google"}' from (values
  ('alvarez.m@school.ac.th', 'Ms. Alvarez'),
  ('alex.k@school.ac.th', 'Alex Kim'),
  ('mia.r@school.ac.th', 'Mia Rossi')) v(e, n);
insert into ids select email, id from auth.users;

select pg_temp.act_as('alvarez.m@school.ac.th');
create temp table t as
  select id as class_id, code from create_class('Grade 10, Section B', '2026-27',
    '[{"name": "Math", "color": "blue"}]');
grant select on t to authenticated, anon;
select pg_temp.act_as('alex.k@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('mia.r@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('alvarez.m@school.ac.th');
select set_manager((select class_id from t), pg_temp.uid('alex.k@school.ac.th'), true);

select pg_temp.act_as('alex.k@school.ac.th');
insert into assignments (class_id, subject_id, title, type, due_on, workload)
select class_id, (select id from subjects where name = 'Math'), 'Worksheet 5.2', 'HOMEWORK',
       current_date + 1, 2 from t;
insert into completions (assignment_id, completed_at) select id, now() - interval '1 minute' from assignments;
insert into personal_overrides (user_id, assignment_id, due_on)
select pg_temp.uid('alex.k@school.ac.th'), id, current_date + 3 from assignments;

create temp table before as
  select m.id, m.role, m.joined_at, c.completed_at
    from memberships m join completions c on c.user_id = m.user_id
   where m.user_id = pg_temp.uid('alex.k@school.ac.th');
grant select on before to authenticated, anon;

-- ---------- remove, then undo ----------
select pg_temp.act_as('alvarez.m@school.ac.th');
delete from memberships where user_id = pg_temp.uid('alex.k@school.ac.th');
select is((select completion_count from assignment_stats), 0, 'removing a member takes their check-off off the count');

select pg_temp.act_as('mia.r@school.ac.th');
select throws_ok($$ select restore_member((select class_id from t), pg_temp.uid('alex.k@school.ac.th')) $$,
  'forbidden', 'a student cannot undo a removal');

select pg_temp.act_as('alvarez.m@school.ac.th');
select lives_ok($$ select restore_member((select class_id from t), pg_temp.uid('alex.k@school.ac.th')) $$,
  'the teacher undoes the removal');
select is((select id from memberships where user_id = pg_temp.uid('alex.k@school.ac.th')),
  (select id from before), '... with the same membership id');
select is((select role::text from memberships where user_id = pg_temp.uid('alex.k@school.ac.th')),
  'STUDENT_MANAGER', '... and the same role');
select is((select completed_at from completions where user_id = pg_temp.uid('alex.k@school.ac.th')),
  (select completed_at from before), 'their check-off comes back with its original time');
select is((select completion_count from assignment_stats), 1, '... and counts again');
-- A personal due date is private to its owner (the teacher can't read it), so count as the admin.
select pg_temp.act_as_admin();
select is((select count(*)::int from personal_overrides where user_id = pg_temp.uid('alex.k@school.ac.th')),
  1, 'their own due date comes back');
select pg_temp.act_as('alvarez.m@school.ac.th');
select throws_ok($$ select restore_member((select class_id from t), pg_temp.uid('alex.k@school.ac.th')) $$,
  'nothing to restore', 'an undo works once');

-- Leaving on your own keeps nothing to undo.
select pg_temp.act_as('mia.r@school.ac.th');
delete from memberships where user_id = pg_temp.uid('mia.r@school.ac.th');
select pg_temp.act_as('alvarez.m@school.ac.th');
select throws_ok($$ select restore_member((select class_id from t), pg_temp.uid('mia.r@school.ac.th')) $$,
  'nothing to restore', 'a teacher cannot pull back someone who left');

-- An old removal can't be undone.
delete from memberships where user_id = pg_temp.uid('alex.k@school.ac.th');
select pg_temp.act_as_admin();
update member_removals set removed_at = now() - interval '11 minutes';
select pg_temp.act_as('alvarez.m@school.ac.th');
select throws_ok($$ select restore_member((select class_id from t), pg_temp.uid('alex.k@school.ac.th')) $$,
  'nothing to restore', 'a removal older than 10 minutes stays');

-- ---------- new code, then undo ----------
select isnt(regenerate_code((select class_id from t)), (select code from t)::text, 'a new code replaces the old one');
select is(restore_code((select class_id from t)), (select code from t)::text,
  'undo brings the old printed code back');
select throws_ok($$ select restore_code((select class_id from t)) $$,
  'nothing to restore', '... once');

select * from finish();
rollback;
