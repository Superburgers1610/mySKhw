-- =====================================================================
-- mySKhw: single-school deployment: allowed domains and the staff list.
-- The allowed domain and the staff list are data, set per deployment (see seed.sql locally).
-- =====================================================================

-- The hosted database doesn't put `extensions` on the path during migrations.
set search_path = public, extensions;

create table public.app_config (
  id                   boolean primary key default true check (id),  -- single row
  allowed_domains      text[] not null,          -- e.g. '{school.ac.th}'
  staff_email_pattern  text,                     -- POSIX regex, e.g. '^[a-z]+\.[a-z]+@school\.ac\.th$'
  updated_at           timestamptz not null default now()
);
alter table public.app_config enable row level security;   -- server/admin only; no client policies

create table public.staff_allowlist (
  email     extensions.citext primary key,
  added_by  text,
  added_at  timestamptz not null default now()
);
alter table public.staff_allowlist enable row level security;  -- server/admin only

create or replace function public.is_staff_email(p_email text)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from staff_allowlist where email = p_email::extensions.citext)
      or coalesce((select p_email ~* staff_email_pattern from app_config where staff_email_pattern is not null), false)
$$;

-- The signed-in user's own staff flag, so the app can show the teacher first run.
create or replace function public.am_i_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select is_staff_email((select email from auth.users where id = auth.uid()))
$$;

-- Reject sign-ups outside the school's domain(s). hd= in the OAuth request is only a hint.
create or replace function public.enforce_school_domain()
returns trigger language plpgsql security definer set search_path = public as $$
declare dom text := lower(split_part(new.email, '@', 2));
begin
  if not exists (select 1 from app_config where dom = any (allowed_domains)) then
    raise exception 'Please sign in with your school Google account.' using errcode = 'P0403';
  end if;
  return new;
end $$;
-- BEFORE trigger on auth.users; fires before handle_new_user (the AFTER trigger). Supabase shows
-- trigger errors to the client as a generic sign-up error, so the app maps any sign-up failure on
-- the Google callback to "Please sign in with your school account".
create trigger enforce_school_domain before insert on auth.users
  for each row execute function public.enforce_school_domain();

-- Failed join-preview lookups per IP, for /api/join/preview (100 per 10 minutes per IP hash).
create table public.join_lookup_failures (      -- server only
  ip_hash      bytea not null,
  user_id      uuid,
  failed_at    timestamptz not null default now()
);
create index join_lookup_failures_idx on public.join_lookup_failures (ip_hash, failed_at);
alter table public.join_lookup_failures enable row level security;
