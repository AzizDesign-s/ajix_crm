-- The profile editor may only update its own display name, with the same platform MFA check as the shell.
-- No broader table SELECT/UPDATE grant and no effect on customer profiles or platform branding.
create or replace function public.save_my_platform_display_name(p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(p_name);
begin
  if v_user is null or not private.is_platform_user() then
    perform private.forbid();
  end if;
  if v_name is null or char_length(v_name) not between 1 and 100 or v_name ~ '[[:cntrl:]]' then
    perform private.fail('Enter a display name between 1 and 100 characters.');
  end if;
  update public.profiles set full_name = v_name where id = v_user;
  if not found then
    perform private.fail('Profile not found.');
  end if;
end;
$$;

revoke execute on function public.save_my_platform_display_name(text) from public, anon;
grant execute on function public.save_my_platform_display_name(text) to authenticated;
