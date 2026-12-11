-- Privacy and permission rules, enforced by the database.
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(68);

-- ---------- helpers: act as a signed-in user, or as the admin ----------
-- User ids live in a temp table the signed-in role can read (it cannot read auth.users).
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

-- ---------- school setup ----------
-- Start from no accounts (npm run db:test:app leaves some behind); all of this rolls back.
delete from public.classes;
delete from auth.users;
insert into app_config (allowed_domains) values ('{school.ac.th}')
  on conflict (id) do update set allowed_domains = excluded.allowed_domains, staff_email_pattern = null,
    allow_password_signups = false;
delete from staff_allowlist;
insert into staff_allowlist (email) values ('alvarez.m@school.ac.th'), ('chen.w@school.ac.th'), ('suda.w@school.ac.th');

select throws_ok(
  $$ insert into auth.users (id, email) values (gen_random_uuid(), 'alexk.2009@gmail.com') $$,
  'P0403', null, 'a personal Gmail account cannot sign up');

select throws_ok(
  $$ insert into auth.users (id, email, raw_app_meta_data)
     values (gen_random_uuid(), 'alvarez.m@school.ac.th', '{"provider": "email"}') $$,
  'P0403', null, 'a password sign-up with a school address is refused (Google only)');

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
select gen_random_uuid(), e, jsonb_build_object('full_name', n), '{"provider": "google"}' from (values
  ('alvarez.m@school.ac.th', 'Ms. Alvarez'),
  ('chen.w@school.ac.th', 'Mr. Chen'),
  ('suda.w@school.ac.th', 'Ms. Suda Wongsa'),
  ('alex.k@school.ac.th', 'Alex Kim'),
  ('mia.r@school.ac.th', 'Mia Rossi'),
  ('sam.k@school.ac.th', 'Sam Kowalski'),
  ('nina.p@school.ac.th', 'Nina Phan')) v(e, n);
insert into ids select email, id from auth.users;

select is((select count(*)::int from profiles), 7, 'every school sign-up gets a profile');

-- ---------- a class, its members ----------
select pg_temp.act_as('alex.k@school.ac.th');
select throws_ok(
  $$ select create_class('Grade 10, Section B', '2026-27', '[]') $$,
  'P0403', null, 'a student cannot create a class');
select is(am_i_staff(), false, 'a student is not staff');

select pg_temp.act_as('alvarez.m@school.ac.th');
select is(am_i_staff(), true, 'a teacher on the allowlist is staff');
create temp table t as
  select id as class_id, code from create_class('Grade 10, Section B', '2026-27',
    '[{"name": "Math", "color": "blue"}, {"name": "Physics", "color": "teal"}]');
grant select on t to authenticated, anon;
select is((select count(*)::int from subjects where name <> 'Other subject'), 2, 'the owner sees the subjects they created');
select create_class('Other class', '', '[{"name": "Other subject", "color": "plum"}]');
select throws_ok(
  $$ insert into timetable_slots (class_id, day_of_week, period_number, subject_id)
     select class_id, 1, 1, (select id from subjects where name = 'Other subject') from t $$,
  'P0001', 'subject does not belong to this class', 'a timetable slot cannot use another class''s subject');
select lives_ok(
  $$ insert into timetable_slots (class_id, day_of_week, period_number, subject_id)
     select class_id, 1, 1, (select id from subjects where name = 'Math') from t $$,
  '... but can use its own');
delete from timetable_slots;
select pg_temp.act_as_admin();
delete from classes where name = 'Other class';
select pg_temp.act_as('alvarez.m@school.ac.th');

select pg_temp.act_as('alex.k@school.ac.th');
select is(join_class((select code from t)) ->> 'kind', 'joined', 'a student joins with the code');
select pg_temp.act_as('mia.r@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('sam.k@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('suda.w@school.ac.th');
select is(join_class((select code from t)) ->> 'kind', 'requested',
  'staff entering a code send a co-teacher request instead');

select pg_temp.act_as('alvarez.m@school.ac.th');
select is((select full_name from profiles where id = pg_temp.uid('suda.w@school.ac.th')), 'Ms. Suda Wongsa',
  'the owner sees who asked to co-teach');
select pg_temp.act_as('alex.k@school.ac.th');
select is((select count(*)::int from profiles where id = pg_temp.uid('suda.w@school.ac.th')), 0,
  '... a student does not');
select pg_temp.act_as('alvarez.m@school.ac.th');
select set_manager((select class_id from t), pg_temp.uid('mia.r@school.ac.th'), true);
select is(add_coteacher((select class_id from t), 'chen.w@school.ac.th'), 'added',
  'the owner adds a staff member as co-teacher');
select is(add_coteacher((select class_id from t), 'sam.k@school.ac.th'), 'notStaff',
  'only staff can become co-teachers');

-- ---------- items and check-offs ----------
select pg_temp.act_as('mia.r@school.ac.th');
insert into assignments (class_id, subject_id, title, type, due_on, workload)
select class_id, (select id from subjects where name = 'Math'), 'Worksheet 5.2', 'HOMEWORK',
       current_date + 1, 2 from t;
select is((select count(*)::int from assignments), 1, 'a Student Manager posts an item');

select pg_temp.act_as('alex.k@school.ac.th');
select throws_ok(
  $$ insert into assignments (class_id, subject_id, title, type, due_on, workload)
     select class_id, (select id from subjects where name = 'Math'), 'Nope', 'HOMEWORK', current_date, 1 from t $$,
  '42501', null, 'a student cannot post items');
insert into completions (assignment_id) select id from assignments;
select pg_temp.act_as('sam.k@school.ac.th');
insert into completions (assignment_id) select id from assignments;

-- Students and managers see only their own completion and the anonymous count.
select pg_temp.act_as('alex.k@school.ac.th');
select is((select count(*)::int from completions), 1, 'a student sees only their own completion');
select is((select user_id from completions), pg_temp.uid('alex.k@school.ac.th'), '... and it is theirs');
select is((select completion_count from assignment_stats), 2, 'a student sees the anonymous count');
select pg_temp.act_as('mia.r@school.ac.th');
select is((select count(*)::int from completions), 0, 'a manager who has not checked off sees no completions');
select is((select count(*)::int from assignment_history), 1, 'a manager can read the item history');
select is((select count(*)::int from assignment_history where new_row::text like '%' || pg_temp.uid('alex.k@school.ac.th') || '%'), 0,
  '... which never names who checked off');

-- Teachers (owner and co-teacher) see who did it, but never check off.
select pg_temp.act_as('alvarez.m@school.ac.th');
select is((select count(*)::int from completions), 2, 'the owner sees every completion');
select pg_temp.act_as('chen.w@school.ac.th');
select is((select count(*)::int from completions), 2, 'a co-teacher sees every completion');
select throws_ok($$ insert into completions (assignment_id) select id from assignments $$,
  '42501', null, 'a teacher cannot check items off');

-- An outsider sees nothing of the class
select pg_temp.act_as('nina.p@school.ac.th');
select is((select count(*)::int from classes) + (select count(*)::int from assignments)
          + (select count(*)::int from assignment_stats) + (select count(*)::int from completions)
          + (select count(*)::int from memberships), 0, 'someone outside the class sees nothing of it');
select is((select count(*)::int from profiles), 1, 'an outsider sees only their own profile');

-- ---------- owner-only rules ----------
select pg_temp.act_as('chen.w@school.ac.th');
select throws_ok($$ select regenerate_code((select class_id from t)) $$,
  'forbidden', 'a co-teacher cannot make a new code');
delete from memberships where user_id = pg_temp.uid('alvarez.m@school.ac.th');
select pg_temp.act_as('alvarez.m@school.ac.th');
delete from memberships where user_id = pg_temp.uid('alvarez.m@school.ac.th');
select is((select count(*)::int from memberships where role = 'TEACHER'), 2,
  'nobody removes the owner, and the owner cannot leave');
select throws_ok($$ update classes set created_by = pg_temp.uid('chen.w@school.ac.th') $$,
  '42501', null, 'ownership cannot be handed over by an update');

-- A student cannot promote themselves
select pg_temp.act_as('alex.k@school.ac.th');
update memberships set role = 'TEACHER' where user_id = pg_temp.uid('alex.k@school.ac.th');
select pg_temp.act_as_admin();
select is((select role::text from memberships where user_id = pg_temp.uid('alex.k@school.ac.th')), 'STUDENT',
  'a student cannot change their own role');

-- A manager cannot rewrite who posted an item or move it to another class
select pg_temp.act_as('mia.r@school.ac.th');
update assignments set created_by = pg_temp.uid('alex.k@school.ac.th'), title = 'Worksheet 5.3';
select pg_temp.act_as_admin();
select is((select created_by from assignments), pg_temp.uid('mia.r@school.ac.th'), 'the author of an item never changes');

-- Leaving a class takes your completions with it
select pg_temp.act_as('sam.k@school.ac.th');
delete from memberships where user_id = pg_temp.uid('sam.k@school.ac.th');
select pg_temp.act_as_admin();
select is((select completion_count from assignment_stats), 1, 'a student who leaves no longer counts');

-- ---------- reminders: only rows that could send in the window come back ----------
select pg_temp.act_as_admin();
insert into assignments (class_id, subject_id, title, type, due_on, due_time, workload, created_by)
  select class_id, (select id from subjects s where s.class_id = t.class_id limit 1), 'Reminder probe', 'HOMEWORK',
         '2030-01-10', '10:00', 2, pg_temp.uid('mia.r@school.ac.th') from t;
insert into notification_settings (user_id, enabled) values (pg_temp.uid('mia.r@school.ac.th'), true)
  on conflict (user_id) do update set enabled = true;
insert into notification_rules values (pg_temp.uid('mia.r@school.ac.th'), 'HOMEWORK', 60);
-- 10:00 Bangkok is 03:00Z, so the hour-before reminder is due at 02:00Z.
create temp table probe as
  select w, (select count(*)::int from reminder_candidates(f::timestamptz, f::timestamptz + interval '5 min')
             where title = 'Reminder probe') n
  from (values ('rule', '2030-01-10 01:58Z'), ('early', '2030-01-10 00:58Z')) v(w, f);
select is((select n from probe where w = 'rule'), 1, 'a reminder due in the window is a candidate');
select is((select n from probe where w = 'early'), 0, '... and not an hour before');
update notification_settings set daily_summary_at = '07:00', quiet_from = '22:00', quiet_to = '09:30'
  where user_id = pg_temp.uid('mia.r@school.ac.th');
select is((select count(*)::int from reminder_candidates('2030-01-09 23:58Z', '2030-01-10 00:03Z')
           where title = 'Reminder probe'), 1, 'the daily summary window brings that day''s items');
select is((select count(*)::int from reminder_candidates('2030-01-10 02:28Z', '2030-01-10 02:33Z')
           where title = 'Reminder probe'), 1, 'a reminder held by quiet hours comes back when they end');
-- Personal tasks follow the Homework times; a done one doesn't remind.
insert into personal_tasks (user_id, title, due_on, due_time, completed_at) values
  (pg_temp.uid('mia.r@school.ac.th'), 'Personal probe', '2030-01-10', '10:00', null),
  (pg_temp.uid('mia.r@school.ac.th'), 'Personal done', '2030-01-10', '10:00', now());
select is((select string_agg(title, ',') from reminder_candidates('2030-01-10 01:58Z', '2030-01-10 02:03Z')
           where personal), 'Personal probe', 'an open personal task is a candidate, marked personal');

-- ---------- change stamps: members only ----------
select pg_temp.act_as('mia.r@school.ac.th');
select is((select count(*)::int from sync_versions where id = (select class_id from t)), 1,
  'a member sees their class''s change stamp');
select pg_temp.act_as('nina.p@school.ac.th');
select is((select count(*)::int from sync_versions where id = (select class_id from t)), 0,
  '... and someone outside the class does not');

-- ---------- push subscriptions, preferences and check-off times ----------
select pg_temp.act_as('alex.k@school.ac.th');
insert into push_subscriptions (user_id, endpoint, p256dh, auth)
  values (pg_temp.uid('alex.k@school.ac.th'), 'https://push.test/1', 'k', 'a');
select pg_temp.act_as('mia.r@school.ac.th');
select claim_push_subscription('https://push.test/1', 'k2', 'a2', 'test');
select pg_temp.act_as_admin();
select is((select user_id from push_subscriptions where endpoint = 'https://push.test/1'),
  pg_temp.uid('mia.r@school.ac.th'), 'signing in on a device takes over its push subscription');

select pg_temp.act_as('mia.r@school.ac.th');
select save_notification_prefs(true, '07:00', null, null, array[(select class_id from t)], 'th',
  '[{"type": "HOMEWORK", "offset": 60}, {"type": "TEST", "offset": 1440}]');
select pg_temp.act_as_admin();
select is((select muted_classes from notification_settings where user_id = pg_temp.uid('mia.r@school.ac.th')),
  array[(select class_id from t)], 'saving reminder preferences keeps the muted classes');
select is((select count(*)::int from notification_rules where user_id = pg_temp.uid('mia.r@school.ac.th')), 2,
  '... and replaces the rules in one go');

select pg_temp.act_as('mia.r@school.ac.th');
insert into completions (assignment_id, user_id, class_id, completed_at)
  select id, pg_temp.uid('mia.r@school.ac.th'), class_id, now() - interval '10 years'
  from assignments where title = 'Reminder probe';
select pg_temp.act_as_admin();
select ok((select completed_at > now() - interval '1 minute' from completions c
           join assignments a on a.id = c.assignment_id
           where a.title = 'Reminder probe' and c.user_id = pg_temp.uid('mia.r@school.ac.th')),
  'a check-off time from before the item existed becomes now');
delete from completions c using assignments a
  where a.id = c.assignment_id and a.title = 'Reminder probe';

-- ---------- join rate limit: 10 failed codes per 10 minutes ----------
select pg_temp.act_as('nina.p@school.ac.th');
select join_class('ZZZZZ' || n) from generate_series(2, 9) n;
select join_class('ZZZZZA'), join_class('ZZZZZB');
select throws_ok($$ select join_class('ZZZZZC') $$, 'P0429', null, 'the 11th failed code in 10 minutes is refused');

-- ---------- planner: plans are private to their owner ----------
select pg_temp.act_as_admin();
create temp table plan_ref as
  select (select id from assignments where title = 'Worksheet 5.3') as item,
         (select id from personal_tasks where title = 'Personal probe') as mias_task;
grant select on plan_ref to authenticated;
select pg_temp.act_as('alex.k@school.ac.th');
insert into personal_tasks (user_id, title) values (pg_temp.uid('alex.k@school.ac.th'), 'Alex own task');
select lives_ok(
  $$ insert into plan_blocks (user_id, assignment_id, day, start_min, minutes)
     select pg_temp.uid('alex.k@school.ac.th'), item, '2030-01-10', 960, 45 from plan_ref $$,
  'a student plans a class task');
select lives_ok(
  $$ insert into plan_blocks (user_id, task_id, day, start_min, minutes)
     select pg_temp.uid('alex.k@school.ac.th'), id, '2030-01-10', 1020, 30
     from personal_tasks where title = 'Alex own task' $$,
  '... and their own personal task');
select throws_ok(
  $$ insert into plan_blocks (user_id, task_id, day, start_min, minutes)
     select pg_temp.uid('alex.k@school.ac.th'), mias_task, '2030-01-10', 1080, 30 from plan_ref $$,
  '42501', null, '... but not someone else''s personal task');
select throws_ok(
  $$ insert into plan_blocks (user_id, assignment_id, day, start_min, minutes)
     select pg_temp.uid('alex.k@school.ac.th'), item, '2030-01-10', 1430, 30 from plan_ref $$,
  '23514', null, 'a block stays inside its day');
select pg_temp.act_as('mia.r@school.ac.th');
select is((select count(*)::int from plan_blocks), 0, 'nobody else sees a student''s plan');
update plan_blocks set start_min = 0;
select throws_ok(
  $$ insert into plan_blocks (user_id, assignment_id, day, start_min, minutes)
     select pg_temp.uid('alex.k@school.ac.th'), item, '2030-01-11', 960, 30 from plan_ref $$,
  '42501', null, '... or adds to it');
select pg_temp.act_as('alex.k@school.ac.th');
select is((select min(start_min)::int from plan_blocks), 960, '... or moves it');
select pg_temp.act_as('alvarez.m@school.ac.th');
select throws_ok(
  $$ insert into plan_blocks (user_id, assignment_id, day, start_min, minutes)
     select pg_temp.uid('alvarez.m@school.ac.th'), item, '2030-01-10', 960, 30 from plan_ref $$,
  '42501', null, 'teachers do not plan class tasks');
select pg_temp.act_as('nina.p@school.ac.th');
select throws_ok(
  $$ insert into plan_blocks (user_id, assignment_id, day, start_min, minutes)
     select pg_temp.uid('nina.p@school.ac.th'), item, '2030-01-10', 960, 30 from plan_ref $$,
  '42501', null, 'an outsider cannot plan a class''s item');
-- The block-start push: 17:00 Bangkok is 10:00Z.
select pg_temp.act_as_admin();
insert into notification_settings (user_id, enabled) values (pg_temp.uid('alex.k@school.ac.th'), true)
  on conflict (user_id) do update set enabled = true;
select is((select string_agg(title, ',') from plan_start_candidates('2030-01-10 09:58Z', '2030-01-10 10:03Z')),
  'Alex own task', 'a block starting in the window is a push candidate');
select pg_temp.act_as('alex.k@school.ac.th');
select throws_ok($$ select * from plan_start_candidates(now(), now()) $$, '42501', null,
  '... and only the reminders job can ask for them');

-- ---------- nothing without signing in ----------
select pg_temp.act_as_admin();
set local role anon;
select throws_ok($$ select * from profiles $$, '42501', null, 'signed-out visitors cannot read profiles');
select throws_ok($$ select * from completions $$, '42501', null, 'signed-out visitors cannot read completions');
select throws_ok($$ select * from plan_blocks $$, '42501', null, 'signed-out visitors cannot read plans');
select throws_ok($$ select join_class('ABCDEF') $$, '42501', null, 'signed-out visitors cannot join');
select throws_ok($$ select * from preview_class((select code from t)) $$, '42501', null,
  'signed-out visitors cannot preview a class: sign in first');

-- ---------- housekeeping ----------
reset role;
select pg_temp.act_as_admin();
insert into assignments (class_id, subject_id, title, type, due_on, workload, created_by, deleted_at)
  select class_id, (select id from subjects s where s.class_id = t.class_id limit 1), 'Long gone',
         'HOMEWORK', '2026-01-10', 2, pg_temp.uid('mia.r@school.ac.th'), now() - interval '40 days' from t;
select pg_temp.act_as('mia.r@school.ac.th'); -- the database takes who from the session
insert into completions (assignment_id, user_id, class_id)
  select id, pg_temp.uid('mia.r@school.ac.th'), class_id from assignments where title = 'Reminder probe';
select pg_temp.act_as_admin();
update classes set archived = true where id = (select class_id from t);
select isnt((select archived_at from classes where id = (select class_id from t)), null,
  'archiving a class stamps when');
update classes set archived_at = now() - interval '2 years' where id = (select class_id from t);
select housekeeping();
select is((select count(*)::int from assignments where title = 'Long gone'), 0,
  'items deleted over 30 days ago are removed for good');
select is((select count(*)::int from completions where class_id = (select class_id from t)), 0,
  'a class archived for a year loses its check-offs');
select is((select coalesce(sum(completion_count), 0)::int from assignment_stats
           where class_id = (select class_id from t)), 0, '... and its counts follow');

select is((select array[rate_ok('t:1', 2, 60), rate_ok('t:1', 2, 60), rate_ok('t:1', 2, 60)]),
  array[true, true, false], 'the rate limit allows max calls per window, then refuses');
select throws_ok($$ set local role authenticated; select rate_ok('t:2', 2, 60) $$, '42501', null,
  'only the server can call the rate limit');

select * from finish();
rollback;
