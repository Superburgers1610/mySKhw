-- The calendar link and account deletion.
set search_path = public, extensions;

-- The link is shown on every device the user signs in on, so the user can read their own raw
-- token (RLS: only their row). The feed still looks it up by hash.
alter table public.calendar_tokens add column token text;

create or replace function public.reset_calendar_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare raw text := encode(gen_random_bytes(18), 'base64');
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  raw := translate(raw, '+/=', '-_');            -- url-safe, 24 chars
  insert into calendar_tokens (user_id, token_hash, token) values (auth.uid(), digest(raw, 'sha256'), raw)
  on conflict (user_id) do update set token_hash = excluded.token_hash, token = excluded.token, created_at = now();
  return raw;
end $$;

-- Deleting an account keeps what the person wrote for their classes: authorship just goes blank.
-- (Owners of active classes are refused earlier; their archived classes stay, ownerless.)
alter table public.classes alter column created_by drop not null;
alter table public.assignments alter column created_by drop not null;
alter table public.classes drop constraint classes_created_by_fkey,
  add foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.assignments drop constraint assignments_created_by_fkey,
  add foreign key (created_by) references public.profiles (id) on delete set null;
alter table public.assignments drop constraint assignments_updated_by_fkey,
  add foreign key (updated_by) references public.profiles (id) on delete set null;
alter table public.assignment_history drop constraint assignment_history_changed_by_fkey,
  add foreign key (changed_by) references public.profiles (id) on delete set null;

-- The items trigger keeps the author on every update; it must let the account deletion blank it.
create or replace function public.assignments_before_write()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.class_id   := old.class_id;
    -- (only the cascade, which runs without a user, may; people can't blank an author)
    new.created_by := case when new.created_by is null and auth.uid() is null then null
                           else old.created_by end;
    new.created_at := old.created_at;
  end if;
  if new.subject_id is not null and not exists (
       select 1 from public.subjects s where s.id = new.subject_id and s.class_id = new.class_id) then
    raise exception 'subject does not belong to this class';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
