-- Google Calendar sync: the worker every minute, and a nightly full sync as self-repair.
-- The worker lives next to the reminders route, so its URL comes from the same Vault secret.
select cron.schedule('myskhw-calendar-sync', '* * * * *', $$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'reminders_url'),
                   '/api/cron/reminders', '/api/cron/calendar-sync'),
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 60000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'reminders_url')
    and exists (select 1 from public.calendar_sync_queue where next_attempt_at <= now())
$$);

-- 03:30 Bangkok (20:30 UTC): every active connection re-checks its whole calendar.
select cron.schedule('myskhw-calendar-nightly', '30 20 * * *', $$
  insert into public.calendar_sync_queue (user_id, source_type, source_id)
  select user_id, 'full', user_id from public.google_calendar_connections where status = 'active'
  on conflict (user_id, source_type, source_id) do nothing
$$);
