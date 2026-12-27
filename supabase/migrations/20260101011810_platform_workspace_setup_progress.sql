-- Expose only the counts from persisted customer checklist reviews.
create function public.platform_workspace_setup_progress(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  -- This existing platform permission check enforces per-account MFA when required.
  if not private.has_platform_permission('organizations.read') then perform private.forbid(); end if;
  if not exists(select 1 from public.organizations o where o.id=p_org) then return null; end if;
  return (select jsonb_build_object(
    'reviewed',count(*) filter(where state='reviewed'),
    'skipped',count(*) filter(where state='skipped'),
    'pending',8-count(*),
    'required_complete',count(*) filter(where step_key in ('profile','business','review') and state='reviewed')=3
  ) from private.workspace_setup_steps where organization_id=p_org);
end;
$$;
revoke all on function public.platform_workspace_setup_progress(uuid) from public,anon,authenticated,service_role;
grant execute on function public.platform_workspace_setup_progress(uuid) to authenticated;
