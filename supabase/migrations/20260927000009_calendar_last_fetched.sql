-- When a calendar app last fetched the link, so Settings can show it's working.
alter table public.calendar_tokens add column last_fetched_at timestamptz;
