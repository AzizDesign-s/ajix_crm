-- Current unqualified lead snapshot; filters by immutable category, not localized labels.
create function public.workspace_dashboard_unqualified_leads(p_org uuid)
returns bigint language plpgsql stable security definer set search_path='' as $$
declare v_count bigint;
begin
  if private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'dashboard','dashboard.read',false) is not true
    or private.crm_allowed(p_org,'leads','leads.read',false) is not true then perform private.forbid(); end if;
  if not exists(select 1 from unnest(array['id','status_id','archived_at']) f(name)
    where private.workspace_field_visible(p_org,'lead',f.name) is not true) then
    select count(*) into v_count from public.leads l
    join public.lead_statuses s on s.organization_id=l.organization_id and s.id=l.status_id
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null
      and s.category='unqualified' and private.crm_can(p_org,'leads','leads.read',l.owner_id,false);
  end if;
  return v_count;
end; $$;
revoke all on function public.workspace_dashboard_unqualified_leads(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_unqualified_leads(uuid) to authenticated;