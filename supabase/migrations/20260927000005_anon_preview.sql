-- =====================================================================
-- mySKhw: the /join preview works before sign-in. Signed-out lookups are limited per IP, not per
-- user: 100 failed codes per 10 minutes (a whole homeroom shares the school's IP, so successful
-- lookups don't count).
-- =====================================================================

set search_path = public, extensions;

-- The caller's IP hash, from the header the Supabase gateway sets.
create or replace function public.request_ip_hash()
returns bytea language sql stable set search_path = public, extensions as $$
  select digest(coalesce(split_part(
    current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1), ''), 'sha256')
$$;

create or replace function public.check_join_rate()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    if (select count(*) from join_lookup_failures
         where ip_hash = request_ip_hash() and failed_at > now() - interval '10 minutes') >= 100 then
      raise exception 'too many attempts, try again in a few minutes' using errcode = 'P0429';
    end if;
  elsif (select count(*) from join_attempts
          where user_id = auth.uid() and attempted_at > now() - interval '10 minutes') >= 10 then
    raise exception 'too many attempts, try again in a few minutes' using errcode = 'P0429';
  end if;
end $$;

create or replace function public.find_class_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  perform check_join_rate();
  select id into cid from classes where code = upper(replace(trim(p_code), ' ', '')) and not archived;
  if cid is null then
    if auth.uid() is null then
      insert into join_lookup_failures (ip_hash) values (request_ip_hash());
    else
      insert into join_attempts (user_id) values (auth.uid());
    end if;
  end if;
  return cid;
end $$;

revoke execute on function public.request_ip_hash() from public, anon, authenticated;
grant execute on function public.preview_class(text) to anon;
