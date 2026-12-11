-- Hidden notices are private to their user.
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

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
  ('mia.r@school.ac.th', 'Mia Rossi'),
  ('nina.p@school.ac.th', 'Nina Phan')) v(e, n);
insert into ids select email, id from auth.users;

select pg_temp.act_as('alvarez.m@school.ac.th');
create temp table t as
  select id as class_id, code from create_class('Grade 10, Section B', '2026-27', '[]');
grant select on t to authenticated, anon;
select pg_temp.act_as('alex.k@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('mia.r@school.ac.th');
select join_class((select code from t));
select pg_temp.act_as('alvarez.m@school.ac.th');
insert into assignments (class_id, title, type, workload)
select class_id, 'No lab tomorrow', 'ANNOUNCEMENT', null from t;
create temp table n as select id from assignments;
grant select on n to authenticated, anon;

select pg_temp.act_as('alex.k@school.ac.th');
select lives_ok($$ insert into notice_dismissals (assignment_id) select id from assignments $$,
  'a student hides a notice of their class');
select is((select count(*)::int from notice_dismissals), 1, '... and sees it hidden');

select pg_temp.act_as('mia.r@school.ac.th');
select is((select count(*)::int from notice_dismissals), 0, 'a classmate cannot see what someone hid');
select pg_temp.act_as('alvarez.m@school.ac.th');
select is((select count(*)::int from notice_dismissals), 0, '... nor can the teacher');

select pg_temp.act_as('nina.p@school.ac.th');
select throws_ok($$ insert into notice_dismissals (assignment_id) select id from n $$,
  '42501', null, 'someone outside the class cannot hide its notice');

select * from finish();
rollback;
