-- Clear only the current member's private recently viewed metadata.
create function public.workspace_clear_recent_records(p_org uuid)
returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare actor uuid := (select auth.uid());
begin
  if actor is null or private.org_can_read(p_org) is not true or not private.has_full_workspace_membership(p_org)
    then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||':bookmark:'||actor::text,0));
  if private.org_can_read(p_org) is not true or not private.has_full_workspace_membership(p_org)
    then perform private.forbid(); end if;
  delete from public.recently_viewed r where r.organization_id=p_org and r.user_id=actor;
  return true;
end; $$;
revoke all on function public.workspace_clear_recent_records(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_clear_recent_records(uuid) to authenticated;
