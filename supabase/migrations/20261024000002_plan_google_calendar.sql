-- Planned blocks in Google Calendar: each block is a timed event in the user's mySKhw calendar, so
-- their day there shows when they'll do the work. On by default; Settings -> Calendar can turn it off.
-- The worker re-diffs the user's whole set on any job (calendarSync.ts), so a block change only has
-- to queue one.
set search_path = public, extensions;

alter table public.google_calendar_connections add column include_plans boolean not null default true;
grant update (include_plans) on public.google_calendar_connections to authenticated;

alter table public.google_event_links drop constraint google_event_links_source_type_check,
  add constraint google_event_links_source_type_check
    check (source_type in ('assignment', 'personal_task', 'plan_block'));
alter table public.calendar_sync_queue drop constraint calendar_sync_queue_source_type_check,
  add constraint calendar_sync_queue_source_type_check
    check (source_type in ('assignment', 'personal_task', 'plan_block', 'full'));

create function public.gcal_on_plan_block()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform gcal_enqueue(old.user_id, 'plan_block', old.id);
  else perform gcal_enqueue(new.user_id, 'plan_block', new.id); end if;
  return null;
end $$;
create trigger gcal_plan_block after insert or update or delete on public.plan_blocks
  for each row execute function public.gcal_on_plan_block();

create or replace function public.gcal_on_options()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.include_personal, new.include_announcements, new.include_events,
      new.keep_completed, new.use_google_reminders, new.include_plans)
     is distinct from
     (old.include_personal, old.include_announcements, old.include_events,
      old.keep_completed, old.use_google_reminders, old.include_plans) then
    perform gcal_enqueue(new.user_id, 'full', new.user_id);
  end if;
  return null;
end $$;
