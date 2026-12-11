-- =====================================================================
-- mySKhw: a class's teachers can see who asked to co-teach it, before they share the class.
-- =====================================================================

set search_path = public, extensions;

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.shares_class_with(id)
    or exists (select 1 from public.co_teacher_requests r
               where r.user_id = profiles.id and public.is_teacher(r.class_id)));
