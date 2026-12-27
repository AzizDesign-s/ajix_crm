-- Development-only caller compares the exact ordered migration filename set. The
-- authenticated function exposes only match / mismatch / unknown, not ledger names.
create function public.workspace_development_schema_matches(p_org uuid,p_digest text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare actual text;
begin
  if private.org_can_read(p_org) is not true or not private.has_full_workspace_membership(p_org) then
    perform private.forbid();
  end if;
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'Invalid schema fingerprint' using errcode='22023'; end if;
  if to_regclass('ajix_meta.schema_migrations') is null then return null; end if;
  -- Dynamic SQL is constant and avoids referencing a ledger absent in installations
  -- managed manually. No digest value or individual filename is returned.
  execute $query$select encode(extensions.digest(coalesce(string_agg(name,E'\n' order by name collate "C"),''),'sha256'),'hex') from ajix_meta.schema_migrations$query$ into actual;
  return actual=p_digest;
exception when undefined_table or undefined_column or undefined_function then
  return null;
end;
$$;
revoke all on function public.workspace_development_schema_matches(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_development_schema_matches(uuid,text) to authenticated;