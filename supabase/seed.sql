-- Local development only (supabase db reset). The school's domain and staff list, matching the
-- mock accounts (src/store/seed.ts). Production sets these by hand once.
insert into public.app_config (allowed_domains, allow_password_signups) values ('{school.ac.th}', true);
insert into public.staff_allowlist (email) values
  ('alvarez.m@school.ac.th'), ('chen.w@school.ac.th'), ('suda.w@school.ac.th'),
  ('okafor.n@school.ac.th'), ('wilai.s@school.ac.th'), ('somsak.t@school.ac.th');
