-- Security hardening: who may call the admin helpers and preview_class, and email addresses that never change.
set search_path = public, extensions;

-- Postgres lets PUBLIC (so signed-out visitors too) run every new function, and a per-schema default
--    can't revoke that. So the helpers below are revoked from public: place_person could put any
--    address in any class in any role, apply_placements handed a waiting placement to whoever asked,
--    setup_class made classes with any owner, admin_note wrote the admin log. Only the functions that
--    check is_school_admin() are callable. supabase/tests/grants.test.sql pins the list of functions
--    each role may call.
revoke execute on function
  public.my_email(),
  public.is_school_admin(),
  public.admin_only(),
  public.admin_note(text, jsonb),
  public.setup_class(text, text, jsonb, uuid),
  public.apply_placements(uuid, text),
  public.place_person(text, uuid, public.member_role, boolean)
from public, anon, authenticated;

-- The admin functions check is_school_admin() themselves; signed-in users keep their explicit grant.
revoke execute on function
  public.am_i_admin(),
  public.admin_classes(),
  public.admin_class(uuid),
  public.admin_find_people(text),
  public.admin_settings(),
  public.admin_log_page(timestamptz),
  public.admin_create_class(text, text),
  public.admin_update_class(uuid, text, text),
  public.admin_set_archived(uuid, boolean),
  public.admin_regenerate_code(uuid),
  public.admin_set_owner(uuid, uuid),
  public.admin_place(text, uuid, public.member_role, boolean),
  public.admin_place_many(jsonb),
  public.admin_remove_member(uuid, uuid),
  public.admin_cancel_placement(text, uuid),
  public.admin_set_admin(text, boolean),
  public.admin_set_staff(text, boolean),
  public.admin_set_staff_pattern(text),
  public.admin_set_domains(text[]),
  public.admin_save_subjects(uuid, jsonb, uuid)
from public, anon;

-- Sign in first: /join doesn't preview a class before sign-in. The signed-out limit counted failures
--    per first X-Forwarded-For address, which a caller can set themselves, and the preview returns the class id.
revoke execute on function public.preview_class(text) from anon;

-- Staff, admins and class lists are all keyed on the email address, so it must never change:
--    an account that could set its own address (Supabase lets a user ask, and with "Confirm email"
--    off the change applies at once) could take a staff or admin address that hasn't signed in.
--    Nothing in the app changes an address; a school that renames someone's Google account deletes
--    the old account instead.
create or replace function public.email_is_fixed()
returns trigger language plpgsql as $$
begin
  if lower(new.email) is distinct from lower(old.email) then
    raise exception 'An account''s email address never changes.' using errcode = 'P0403';
  end if;
  return new;
end $$;
revoke execute on function public.email_is_fixed() from public, anon, authenticated;
create trigger email_is_fixed before update of email on auth.users
  for each row execute function public.email_is_fixed();
