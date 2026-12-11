-- Hidden notices follow the user to every device: one private row per user and notice.
-- Only the user reads or writes their own rows: nobody else, teachers included, sees what anyone
-- hid. Rows go with the user (profile) or the notice (assignment).

create table public.notice_dismissals (
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  assignment_id  uuid not null references public.assignments (id) on delete cascade,
  dismissed_at   timestamptz not null default now(),
  primary key (user_id, assignment_id)
);
alter table public.notice_dismissals enable row level security;
revoke all on public.notice_dismissals from anon;
grant select, insert, delete on public.notice_dismissals to authenticated;

create policy notice_dismissals_own on public.notice_dismissals for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.assignments a
                 where a.id = assignment_id and public.is_member(a.class_id)));
