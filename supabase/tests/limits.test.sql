-- Storage limits: one account can't grow a table without bound, while
-- everything the app writes still fits and server jobs are never capped.
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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

-- ---------- a teacher, a student, a class ----------
delete from public.classes;
delete from auth.users;
insert into app_config (allowed_domains) values ('{school.ac.th}')
  on conflict (id) do update set allowed_domains = excluded.allowed_domains, staff_email_pattern = null,
    allow_password_signups = false;
delete from staff_allowlist;
insert into staff_allowlist (email) values ('alvarez.m@school.ac.th');
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
select gen_random_uuid(), e, jsonb_build_object('full_name', n), '{"provider": "google"}' from (values
  ('alvarez.m@school.ac.th', 'Ms. Alvarez'), ('alex.k@school.ac.th', 'Alex Kim')) v(e, n);
insert into ids select email, id from auth.users;

select pg_temp.act_as('alvarez.m@school.ac.th');
create temp table t as
  select id as class_id from create_class('Grade 10, Section B', '', '[{"name": "Math", "color": "blue"}]');
grant select on t to authenticated;

-- ---------- class tables (teachers and class reps) ----------
select lives_ok(
  $$ insert into bell_periods (class_id, sort_order, starts, ends)
     select class_id, 100 + n, '17:00', '17:10' from t, generate_series(1, 21) n $$,
  'a class can have 30 bell periods (9 by default)');
select throws_ok(
  $$ insert into bell_periods (class_id, sort_order, starts, ends) select class_id, 200, '18:00', '18:10' from t $$,
  'P0413', null, '... and no more');
select lives_ok(
  $$ insert into assignments (class_id, subject_id, title, type, due_on, workload)
     select class_id, (select id from subjects where name = 'Math'), 'Item ' || n, 'HOMEWORK', current_date, 1
     from t, generate_series(1, 300) n $$,
  'a class takes 300 new items in a day');
select throws_ok(
  $$ insert into assignments (class_id, subject_id, title, type, due_on, workload)
     select class_id, (select id from subjects where name = 'Math'), 'One more', 'HOMEWORK', current_date, 1 from t $$,
  'P0413', null, '... and refuses the 301st (a script, not a class rep)');
select throws_ok(
  $$ update timetable_settings set lunch = '[1, 2, 3]' where class_id = (select class_id from t) $$,
  '23514', null, 'the lunch map must be a small object');
select throws_ok(
  $$ update timetable_settings set short_days = array(select current_date + n from generate_series(1, 61) n)
     where class_id = (select class_id from t) $$,
  '23514', null, 'a class has at most 60 short days');

-- ---------- one student's own rows ----------
select pg_temp.act_as('alex.k@school.ac.th');
select lives_ok(
  $$ insert into notification_rules (user_id, item_type, offset_min)
     select pg_temp.uid('alex.k@school.ac.th'), 'HOMEWORK', 4 + n from generate_series(1, 30) n $$,
  'an account can have 30 reminder rules');
select throws_ok(
  $$ insert into notification_rules (user_id, item_type, offset_min)
     values (pg_temp.uid('alex.k@school.ac.th'), 'TEST', 60) $$,
  'P0413', null, '... and no more');
select lives_ok(
  $$ select save_notification_prefs(true, null, null, null, '{}', 'en', (
       select jsonb_agg(jsonb_build_object('type', ty, 'offset', o))
       from unnest(array['HOMEWORK', 'TEST', 'QUIZ', 'PROJECT', 'EVENT']) ty, unnest(array[15, 60, 1440]) o)) $$,
  'saving the most Settings allows (3 per type) still works');
select lives_ok(
  $$ insert into personal_tasks (user_id, title)
     select pg_temp.uid('alex.k@school.ac.th'), 'Task ' || n from generate_series(1, 5000) n $$,
  'an account can have 5,000 personal tasks');
select throws_ok(
  $$ insert into personal_tasks (user_id, title) values (pg_temp.uid('alex.k@school.ac.th'), 'One more') $$,
  'P0413', null, '... and no more');
select claim_push_subscription('https://fcm.googleapis.com/fcm/send/lt' || n, 'key', 'auth', null)
  from generate_series(1, 12) n;
select is((select count(*)::int from push_subscriptions), 10, 'an account keeps its newest 10 devices');
select throws_ok(
  $$ update profiles set timezone = repeat('x', 65) where id = pg_temp.uid('alex.k@school.ac.th') $$,
  '23514', null, 'a time zone is at most 64 characters');

-- ---------- the server is never capped ----------
select pg_temp.act_as_admin();
select lives_ok(
  $$ insert into notification_rules (user_id, item_type, offset_min)
     select pg_temp.uid('alex.k@school.ac.th'), 'QUIZ', 100 + n from generate_series(1, 25) n $$,
  'server jobs and seeds write without the caps');

select * from finish();
rollback;
