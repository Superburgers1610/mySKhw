-- Which functions the app's roles may call. Postgres lets PUBLIC run every new function unless its
-- migration revokes that, so this pins the list: a new function that people should call is added here
-- on purpose, and one that slipped through fails the suite.
-- Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

create temp view callable as
select r.who, p.proname::text as fn
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join (values ('anon'), ('authenticated')) r(who)
where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
  and has_function_privilege(r.who, p.oid, 'execute');

select is_empty($$ select fn from callable where who = 'anon' $$,
  'signed-out visitors can call no function');

select set_eq($$ select fn from callable where who = 'authenticated' $$, array[
  -- used inside row-level security and realtime policies
  'can_manage', 'is_member', 'is_owner', 'is_teacher', 'my_role', 'shares_class_with',
  'my_class_ids', 'my_teacher_class_ids', 'visible_profile_ids',
  -- the app's calls; each checks who is asking
  'add_coteacher', 'am_i_staff', 'claim_push_subscription', 'create_class', 'join_class',
  'preview_class', 'regenerate_code', 'remove_subject', 'reset_calendar_token', 'restore_code',
  'restore_member',
  'resolve_coteacher_request', 'save_notification_prefs', 'save_timetable', 'set_manager',
  -- the admin panel; each checks is_school_admin()
  'am_i_admin', 'admin_cancel_placement', 'admin_class', 'admin_classes', 'admin_create_class',
  'admin_find_people', 'admin_log_page', 'admin_place', 'admin_place_many', 'admin_regenerate_code',
  'admin_remove_member', 'admin_save_subjects', 'admin_set_admin', 'admin_set_archived',
  'admin_set_domains', 'admin_set_owner', 'admin_set_staff', 'admin_set_staff_pattern',
  'admin_settings', 'admin_update_class'
], 'signed-in users can call exactly these');

select * from finish();
rollback;
