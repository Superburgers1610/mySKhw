-- =====================================================================
-- mySKhw: which functions signed-in users may call. Everything else (triggers, helpers,
-- gen_class_code, find_class_by_code, is_staff_email, the calendar worker) stays internal.
-- =====================================================================

-- The hosted database doesn't put `extensions` on the path during migrations.
set search_path = public, extensions;

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  -- RPCs
  public.create_class(text, text, jsonb),
  public.preview_class(text),
  public.join_class(text),
  public.regenerate_code(uuid),
  public.set_manager(uuid, uuid, boolean),
  public.add_coteacher(uuid, text),
  public.resolve_coteacher_request(uuid, boolean),
  public.remove_subject(uuid, uuid),
  public.student_summaries(uuid),
  public.reset_calendar_token(),
  public.am_i_staff(),
  -- used inside RLS policies, so they must be callable by the querying role
  public.my_role(uuid), public.is_member(uuid), public.can_manage(uuid),
  public.is_teacher(uuid), public.is_owner(uuid), public.shares_class_with(uuid)
to authenticated;
