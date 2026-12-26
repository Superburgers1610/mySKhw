-- School admins: who gets in, what they can change, class lists, and no completions.
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

-- ---------- helpers (as in privacy.test.sql) ----------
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
-- Reads past row-level security (an admin is not a member of the classes they run).
create function pg_temp.owner_of(p_class uuid) returns uuid language sql security definer as $$
  select created_by from public.classes where id = p_class
$$;
create function pg_temp.role_of(p_class uuid, p_email text) returns text language sql security definer as $$
  select role::text from public.memberships where class_id = p_class and user_id = pg_temp.uid(p_email)
$$;
create function pg_temp.count_in(p_table text, p_class uuid) returns int language plpgsql security definer as $$
declare n int;
begin
  execute format('select count(*) from public.%I where class_id = $1', p_table) into n using p_class;
  return n;
end $$;
create function pg_temp.sign_up(p_email text, p_name text) returns void language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (gen_random_uuid(), p_email, jsonb_build_object('full_name', p_name), '{"provider": "google"}');
  insert into ids select email, id from auth.users where email = p_email;
end $$;

-- ---------- school setup ----------
delete from public.classes;
delete from auth.users;
delete from admin_log;
insert into app_config (allowed_domains) values ('{school.ac.th}')
  on conflict (id) do update set allowed_domains = excluded.allowed_domains, staff_email_pattern = null,
    allow_password_signups = false;
delete from staff_allowlist;
insert into staff_allowlist (email) values ('alvarez.m@school.ac.th'), ('chen.w@school.ac.th'), ('wilai.s@school.ac.th');
delete from school_admins;
insert into school_admins (email) values ('support.myskhw@gmail.com');

-- ---------- who gets in ----------
select lives_ok($$ select pg_temp.sign_up('support.myskhw@gmail.com', 'mySKhw Support') $$,
  'the support Gmail can sign up: it is an admin');
select throws_ok($$ select pg_temp.sign_up('alexk.2009@gmail.com', 'Alex') $$,
  'P0403', null, 'any other Gmail still cannot');
select pg_temp.sign_up('alvarez.m@school.ac.th', 'Ms. Alvarez');
select pg_temp.sign_up('chen.w@school.ac.th', 'Mr. Chen');
select pg_temp.sign_up('alex.k@school.ac.th', 'Alex Kim');
select pg_temp.sign_up('mia.r@school.ac.th', 'Mia Rossi');

select pg_temp.act_as('alex.k@school.ac.th');
select is(am_i_admin(), false, 'a student is not an admin');
select throws_ok($$ select admin_classes() $$, 'P0403', null, 'a student cannot list classes as admin');
select throws_ok($$ select admin_create_class('Hack', '') $$, 'P0403', null, '... or create one');
select throws_ok($$ select count(*) from class_placements $$, '42501', null, '... or read placements');
select throws_ok($$ select count(*) from admin_log $$, '42501', null, '... or the admin log');
select pg_temp.act_as('alvarez.m@school.ac.th');
select throws_ok($$ select admin_place('mia.r@school.ac.th', gen_random_uuid(), 'STUDENT', false) $$,
  'P0403', null, 'a teacher is not an admin either');
-- The helpers behind the admin functions have no admin check of their own, so nobody may call them.
select pg_temp.act_as('alex.k@school.ac.th');
select throws_ok($$ select place_person('alex.k@school.ac.th', gen_random_uuid(), 'STUDENT_MANAGER', false) $$,
  '42501', null, 'nobody calls place_person directly');
select throws_ok($$ select apply_placements(gen_random_uuid(), 'wilai.s@school.ac.th') $$,
  '42501', null, '... or takes someone''s waiting placement');
select throws_ok($$ select setup_class('Hack', '', '[]', null) $$, '42501', null, '... or calls setup_class');
select throws_ok($$ select admin_note('class.create', '{}') $$, '42501', null, '... or writes the admin log');
select pg_temp.act_as_admin();
select throws_ok($$ update auth.users set email = 'okafor.n@school.ac.th' where email = 'alex.k@school.ac.th' $$,
  'P0403', null, 'an account''s email address never changes (staff and admins are known by it)');

-- ---------- an empty class ----------
select pg_temp.act_as('support.myskhw@gmail.com');
select is(am_i_admin(), true, 'the support account is an admin');
create temp table c as select admin_create_class('M.1/1', '2569') as id;
grant select on c to authenticated;
select is(pg_temp.owner_of((select id from c)), null, 'an admin''s class starts with no owner');
select is(pg_temp.count_in('memberships', (select id from c)), 0, '... and nobody in it');
select is(pg_temp.count_in('bell_periods', (select id from c)), 9, '... with the default bells');

-- ---------- placing people ----------
select is(admin_place('alex.k@school.ac.th', (select id from c), 'STUDENT', false), 'added',
  'someone with an account is placed at once');
select is(admin_place('alex.k@school.ac.th', (select id from c), 'STUDENT_MANAGER', false), 'updated',
  'placing them again changes their role');
select is(pg_temp.role_of((select id from c), 'alex.k@school.ac.th'), 'STUDENT_MANAGER', '... to Student Manager');
select is(admin_place('nina.p@school.ac.th', (select id from c), 'STUDENT', false), 'pending',
  'someone without an account waits for their first sign-in');
select is(admin_place('nina.p@school.ac.th', (select id from c), 'STUDENT_MANAGER', false), 'pending',
  'placing someone waiting again changes the role they wait with');
select is(admin_class((select id from c)) #>> '{pending,0,role}', 'STUDENT_MANAGER', '... to Student Manager');
select is(admin_place('mia.r@school.ac.th', (select id from c), 'TEACHER', false), 'notStaff',
  'only staff can teach');
select is(admin_place('chen.w@school.ac.th', (select id from c), 'STUDENT', false), 'staffAsStudent',
  'staff cannot be students');
select is(admin_place('someone@gmail.com', (select id from c), 'STUDENT', false), 'badDomain',
  'an address that cannot sign in is refused');
select is(admin_place('wilai.s@school.ac.th', (select id from c), 'TEACHER', true), 'pending',
  'a teacher can be placed as owner before signing in');

select pg_temp.act_as_admin();
select pg_temp.sign_up('nina.p@school.ac.th', 'Nina Phan');
select pg_temp.sign_up('wilai.s@school.ac.th', 'Ms. Wilai');
select is(pg_temp.role_of((select id from c), 'nina.p@school.ac.th'), 'STUDENT_MANAGER',
  'a waiting student is in the class at first sign-in, in the role they waited with');
select is(pg_temp.owner_of((select id from c)), pg_temp.uid('wilai.s@school.ac.th'), 'a waiting owner owns the class at first sign-in');
select is((select count(*)::int from class_placements), 0, 'applied placements are gone');

select pg_temp.act_as('support.myskhw@gmail.com');
select is(admin_place('alvarez.m@school.ac.th', (select id from c), 'TEACHER', true), 'added',
  'an admin can make a teacher the owner directly');
select is(pg_temp.owner_of((select id from c)), pg_temp.uid('alvarez.m@school.ac.th'), '... replacing the owner');
select throws_ok(format('select admin_set_owner(%L, %L)', (select id from c), pg_temp.uid('alex.k@school.ac.th')),
  'P0001', 'notTeacher', 'only a teacher of the class can own it');
select lives_ok(format('select admin_set_owner(%L, %L)', (select id from c), pg_temp.uid('wilai.s@school.ac.th')),
  '... a co-teacher can');
select admin_remove_member((select id from c), pg_temp.uid('wilai.s@school.ac.th'));
select is(pg_temp.owner_of((select id from c)), null, 'removing the owner leaves the class without one');
select is(admin_place_many(jsonb_build_array(
    jsonb_build_object('email', 'mia.r@school.ac.th', 'classId', (select id from c), 'role', 'STUDENT'),
    jsonb_build_object('email', 'not-an-email', 'classId', (select id from c), 'role', 'STUDENT')))
  -> 1 ->> 'result', 'badDomain', 'a class list reports each row');
select is(pg_temp.role_of((select id from c), 'mia.r@school.ac.th'), 'STUDENT', '... and places the good ones');

-- ---------- subjects (the Class page's editor, from /admin) ----------
create temp table s as select gen_random_uuid() as math, gen_random_uuid() as art;
grant select on s to authenticated;
select pg_temp.act_as('alex.k@school.ac.th');
select throws_ok(format('select admin_save_subjects(%L, %L)', (select id from c), '[]'),
  'P0403', null, 'a student cannot change subjects as admin');
select pg_temp.act_as('support.myskhw@gmail.com');
select admin_save_subjects((select id from c), jsonb_build_array(
  jsonb_build_object('id', (select math from s), 'name', 'Math', 'color', 'blue'),
  jsonb_build_object('id', (select art from s), 'name', 'Art', 'color', 'teal')));
select is(admin_class((select id from c)) #>> '{subjects,1,name}', 'Art', 'an admin adds subjects, in order');
select admin_save_subjects((select id from c), jsonb_build_array(
  jsonb_build_object('id', (select art from s), 'name', 'Visual art', 'color', 'green', 'teacherName', 'Ms. Lee',
    'room', 'Art room 2'),
  jsonb_build_object('id', (select math from s), 'name', 'Math', 'color', 'blue')));
select is((admin_class((select id from c)) #> '{subjects,0}') - 'id',
  '{"name": "Visual art", "color": "green", "teacherName": "Ms. Lee", "room": "Art room 2", "sortOrder": 0, "items": 0}'::jsonb,
  '... renames, recolors, reorders them and saves the room');
select pg_temp.act_as_admin();
insert into assignments (class_id, subject_id, title, type, due_on, workload, created_by)
values ((select id from c), (select art from s), 'Poster', 'HOMEWORK', current_date, 2, pg_temp.uid('alex.k@school.ac.th'));
select pg_temp.act_as('support.myskhw@gmail.com');
select is((admin_class((select id from c)) #>> '{subjects,0,items}')::int, 1, 'a subject says how many items use it');
select throws_ok(format('select admin_save_subjects(%L, %L)', (select id from c),
    jsonb_build_array(jsonb_build_object('id', (select math from s), 'name', 'Math', 'color', 'blue'))),
  'P0001', 'subjectInUse', 'a subject with homework cannot go without somewhere to move it');
select lives_ok(format('select admin_save_subjects(%L, %L, %L)', (select id from c),
    jsonb_build_array(jsonb_build_object('id', (select math from s), 'name', 'Math', 'color', 'blue')),
    (select math from s)),
  '... and with one, it goes');
select pg_temp.act_as_admin();
select is((select subject_id from assignments where title = 'Poster'), (select math from s),
  'its homework moved to the subject chosen');
select is(pg_temp.count_in('subjects', (select id from c)), 1, '... and the subject is gone');
select pg_temp.act_as('support.myskhw@gmail.com');

-- ---------- the timetable (one save_timetable for managers, teachers and admins) ----------
create temp table tt as select jsonb_build_array(jsonb_build_object('day_of_week', 1, 'period_number', 1,
    'subject_id', (select math from s), 'room', '204')) as slots,
  jsonb_build_array(jsonb_build_object('sort_order', 1, 'period_number', 1, 'starts', '08:00', 'ends', '08:50'),
    jsonb_build_object('sort_order', 2, 'period_number', 2, 'starts', '08:50', 'ends', '09:40')) as bells,
  '{"include_saturday": true, "include_sunday": false, "lunch": {"1": 2},
    "short_days": ["2026-12-30"]}'::jsonb as settings;
grant select on tt to authenticated;
select pg_temp.act_as('mia.r@school.ac.th');
select throws_ok(format('select save_timetable(%L, %L, %L, %L)', (select id from c),
    (select slots from tt), (select bells from tt), (select settings from tt)),
  'P0403', null, 'a student cannot change the timetable');
select pg_temp.act_as('support.myskhw@gmail.com');
select lives_ok(format('select save_timetable(%L, %L, %L, %L)', (select id from c),
    (select slots from tt), (select bells from tt), (select settings from tt)),
  'an admin saves a class''s timetable in one call');
select is((admin_class((select id from c)) #> '{timetable,slots,0}') - 'id' - 'class_id',
  jsonb_build_object('day_of_week', 1, 'period_number', 1, 'subject_id', (select math from s), 'room', '204'),
  '... the slots');
select is(admin_class((select id from c)) #>> '{timetable,bells,1,ends}', '09:40:00', '... the bells, in order');
select is((admin_class((select id from c)) #> '{timetable,settings}') - 'class_id',
  (select settings from tt), '... and the weekend, lunch and short days');
select pg_temp.act_as('alex.k@school.ac.th');
select lives_ok(format('select save_timetable(%L, %L, %L, %L)', (select id from c), '[]',
    (select bells from tt), (select settings - 'short_days' from tt)),
  'a Student Manager saves with the same call');
select pg_temp.act_as_admin();
select is((select short_days from timetable_settings where class_id = (select id from c)), array['2026-12-30']::date[],
  '... and a save without short_days (an older app) keeps them');
select is((select count(*)::int from admin_log where action = 'class.timetable'), 1, '... and only the admin''s save is logged');
select pg_temp.act_as('support.myskhw@gmail.com');

-- ---------- structure, never completions ----------
select ok(admin_class((select id from c))::text !~* 'complet|done|percent',
  'the class view has members and roles, no completions');
select is(jsonb_array_length(admin_class((select id from c)) -> 'members'), 4, '... all four members');

-- ---------- school settings ----------
select throws_ok($$ select admin_set_admin('support.myskhw@gmail.com', false) $$, 'P0001', 'lastAdmin',
  'the last admin cannot be removed');
select admin_set_admin('alvarez.m@school.ac.th', true);
select pg_temp.act_as('alvarez.m@school.ac.th');
select is(am_i_admin(), true, 'an admin can add another');
select throws_ok($$ select admin_set_domains('{}') $$, 'P0001', 'noDomains', 'the domain list cannot be emptied');
select admin_set_domains(array['@School.ac.th', 'sk.ac.th']);
select throws_ok($$ select admin_set_staff_pattern('[') $$, 'P0001', 'badPattern', 'a broken staff pattern is refused');
select admin_set_staff_pattern('@sk\.ac\.th$');
select pg_temp.act_as_admin();
select ok((select allowed_domains from app_config) @> array['school.ac.th', 'sk.ac.th'], 'domains are cleaned and saved');
select is(is_staff_email('somchai.k@sk.ac.th'), true, 'the staff pattern makes staff');

-- ---------- teachers still create their own classes ----------
select pg_temp.act_as('chen.w@school.ac.th');
select is((select created_by from create_class('Grade 9', '', '[]')), pg_temp.uid('chen.w@school.ac.th'),
  'a teacher''s own class is still theirs');

select pg_temp.act_as_admin();
select ok((select count(*) from admin_log) >= 10, 'admin actions are logged');
select pg_temp.act_as('support.myskhw@gmail.com');
select ok(jsonb_array_length(admin_log_page()) >= 10, '... and admins read the log, newest first');

select * from finish();
rollback;
