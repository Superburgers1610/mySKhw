-- Supabase's API loads pg-safeupdate, which refuses an UPDATE without a WHERE clause, even inside a
-- function, so the update below names the single app_config row (id = true).
create or replace function public.admin_set_staff_pattern(p_pattern text)
returns void language plpgsql security definer set search_path = public as $$
declare pat text := nullif(trim(p_pattern), '');
begin
  perform admin_only();
  begin
    perform 'x' ~* pat;
  exception when others then
    raise exception 'badPattern' using errcode = 'P0001';
  end;
  update app_config set staff_email_pattern = pat, updated_at = now() where id;
  perform admin_note('settings.staffPattern', jsonb_build_object('pattern', pat));
end $$;
