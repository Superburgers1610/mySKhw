-- Push reminders: the candidates query for /api/cron/reminders, and the schedules.
set search_path = public, extensions;

-- Unfinished class items near their due date for everyone with notifications on, with personal
-- due dates applied (events can't be overridden). Server only.
create or replace function public.reminder_candidates(p_from date, p_to date)
returns table (user_id uuid, assignment_id uuid, title text, type public.item_type, due_on date, due_time time)
language sql stable security definer set search_path = public as $$
  select m.user_id, a.id, a.title, a.type,
         coalesce(o.due_on, a.due_on),
         case when o.user_id is null then a.due_time else o.due_time end
  from notification_settings s
  join memberships m on m.user_id = s.user_id and m.role <> 'TEACHER'
  join classes c on c.id = m.class_id and not c.archived
  join assignments a on a.class_id = m.class_id and a.deleted_at is null and a.type <> 'ANNOUNCEMENT'
  left join personal_overrides o on o.assignment_id = a.id and o.user_id = m.user_id and a.type <> 'EVENT'
  where s.enabled
    and coalesce(o.due_on, a.due_on) between p_from and p_to
    and not exists (select 1 from completions x where x.assignment_id = a.id and x.user_id = m.user_id)
$$;
revoke execute on function public.reminder_candidates(date, date) from public, anon, authenticated;
grant execute on function public.reminder_candidates(date, date) to service_role;

-- Every minute, call the app's reminders route. The URL and secret live in Vault (set once per
-- project); without them the job does nothing.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('myskhw-reminders', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_url'),
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'reminders_url')
$$);

-- Dedupe rows are kept 30 days.
select cron.schedule('myskhw-notification-log-purge', '17 3 * * *',
  $$ delete from public.notification_log where sent_at < now() - interval '30 days' $$);
