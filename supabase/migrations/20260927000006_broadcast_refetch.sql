-- =====================================================================
-- mySKhw: live updates for changes that don't otherwise broadcast. These are rare, so they carry
-- no data: 'REFETCH' tells the listening clients to reload what they may see.
-- Members and class edits go to the class channel, requests to its teachers, and anything about one
-- person to their own channel (joined, removed, personal tasks on another device).
-- =====================================================================

set search_path = public, extensions;

create or replace function public.broadcast_refetch()
returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; topics text[];
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  topics := case tg_table_name
    when 'memberships'         then array['class:' || (r ->> 'class_id'), 'user:' || (r ->> 'user_id')]
    when 'co_teacher_requests' then array['class:' || (r ->> 'class_id') || ':teacher', 'user:' || (r ->> 'user_id')]
    when 'classes'             then array['class:' || (r ->> 'id')]
    else                            array['user:' || (r ->> 'user_id')]   -- personal tasks and overrides
  end;
  for i in 1 .. array_length(topics, 1) loop
    perform realtime.send('{}'::jsonb, 'REFETCH', topics[i], true);
  end loop;
  return null;
end $$;

create trigger memberships_refetch after insert or update or delete on public.memberships
  for each row execute function public.broadcast_refetch();
create trigger requests_refetch after insert or delete on public.co_teacher_requests
  for each row execute function public.broadcast_refetch();
create trigger classes_refetch after update on public.classes
  for each row execute function public.broadcast_refetch();
create trigger personal_tasks_refetch after insert or update or delete on public.personal_tasks
  for each row execute function public.broadcast_refetch();
create trigger overrides_refetch after insert or update or delete on public.personal_overrides
  for each row execute function public.broadcast_refetch();

revoke execute on function public.broadcast_refetch() from public, anon, authenticated;
