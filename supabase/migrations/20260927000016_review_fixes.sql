-- Fixes to push subscriptions, notification preferences, completions and calendar tokens.
set search_path = public, extensions;

-- A device's push subscription belongs to whoever is signed in on it. The endpoint is the
--    device's own secret, so the signed-in user takes over a row another account left behind
--    (row-level security alone would refuse that, and the old account would keep getting pushes).
create or replace function public.claim_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
revoke execute on function public.claim_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.claim_push_subscription(text, text, text, text) to authenticated;

-- Updates from a class are muted per class (muted_classes).
alter table public.notification_settings drop column class_updates,
  add column muted_classes uuid[] not null default '{}';

-- Saves reminder preferences in one transaction, so a failure can't drop the rules halfway.
-- Runs as the user, so row-level security still applies.
create or replace function public.save_notification_prefs(
  p_enabled boolean, p_daily_at time, p_quiet_from time, p_quiet_to time,
  p_muted uuid[], p_locale text, p_rules jsonb)
returns void language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not authenticated'; end if;
  update profiles set locale = p_locale where id = me;
  insert into notification_settings
    (user_id, enabled, daily_summary_at, quiet_from, quiet_to, muted_classes, updated_at)
  values (me, p_enabled, p_daily_at, p_quiet_from, p_quiet_to, coalesce(p_muted, '{}'), now())
  on conflict (user_id) do update set enabled = excluded.enabled,
    daily_summary_at = excluded.daily_summary_at, quiet_from = excluded.quiet_from,
    quiet_to = excluded.quiet_to, muted_classes = excluded.muted_classes, updated_at = now();
  delete from notification_rules where user_id = me;
  insert into notification_rules (user_id, item_type, offset_min)
  select distinct me, (r ->> 'type')::item_type, (r ->> 'offset')::int
  from jsonb_array_elements(coalesce(p_rules, '[]')) r;
end $$;
revoke execute on function public.save_notification_prefs(boolean, time, time, time, uuid[], text, jsonb)
  from public, anon;
grant execute on function public.save_notification_prefs(boolean, time, time, time, uuid[], text, jsonb)
  to authenticated;

-- An undone un-check keeps the original check-off time, and an offline check-off keeps when it
-- happened. The app's time is trusted between the item's posting and now.
create or replace function public.completions_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select class_id, type, deleted_at, created_at into a from assignments where id = new.assignment_id;
  if a is null or a.deleted_at is not null then raise exception 'assignment not found'; end if;
  if a.type in ('EVENT', 'ANNOUNCEMENT') then raise exception 'this item cannot be completed'; end if;
  new.class_id := a.class_id;
  new.user_id := auth.uid();
  if new.completed_at is null or new.completed_at not between a.created_at and now() then
    new.completed_at := now();
  end if;
  return new;
end $$;

-- Students don't listen live, so a check-off isn't echoed to their own channel. The count goes to
-- the class and the name to teachers.
create or replace function public.broadcast_completion()
returns trigger language plpgsql security definer set search_path = public as $$
declare r completions; cnt int; ev text;
begin
  if tg_op = 'INSERT' then r := new; ev := 'TASK_COMPLETED';
  else r := old; ev := 'TASK_UNCOMPLETED'; end if;
  select completion_count into cnt from assignment_stats where assignment_id = r.assignment_id;
  perform realtime.send(jsonb_build_object('assignmentId', r.assignment_id, 'count', cnt),
                        'STATS_UPDATED', 'class:' || r.class_id::text, true);
  perform realtime.send(to_jsonb(r), ev, 'class:' || r.class_id::text || ':teacher', true);
  return null;
end $$;

-- The app builds the teacher overview itself (domain/roster.ts), so this RPC is dropped.
drop function public.student_summaries(uuid);

-- The raw token is stored so every device can show the link, and the feed looks the token up directly.
create unique index calendar_tokens_token_idx on public.calendar_tokens (token);
alter table public.calendar_tokens drop column token_hash;
create or replace function public.reset_calendar_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare raw text := translate(encode(gen_random_bytes(18), 'base64'), '+/=', '-_'); -- url-safe
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into calendar_tokens (user_id, token) values (auth.uid(), raw)
  on conflict (user_id) do update set token = excluded.token, created_at = now();
  return raw;
end $$;
