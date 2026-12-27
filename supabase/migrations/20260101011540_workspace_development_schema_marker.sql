-- Minimal authenticated workspace readiness marker; no data or schema metadata
-- disclosed. The local development layout only calls this after resolving an
-- authorized workspace. Ordered migration replay provides the actual proof.
create function public.workspace_development_schema_status(p_org uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if private.org_can_read(p_org) is not true or not private.has_full_workspace_membership(p_org) then
    perform private.forbid();
  end if;
  return true;
end;
$$;
revoke all on function public.workspace_development_schema_status(uuid) from public,anon,authenticated;
grant execute on function public.workspace_development_schema_status(uuid) to authenticated;
