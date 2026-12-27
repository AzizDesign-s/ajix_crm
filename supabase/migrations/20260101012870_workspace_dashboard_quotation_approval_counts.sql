-- Current internal quotation approval snapshot, independent of customer responses or financial values.
create function public.workspace_dashboard_quotation_approval_counts(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
  if private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'dashboard','dashboard.read',false) is not true
    or private.crm_allowed(p_org,'quotations','quotations.read',false) is not true then perform private.forbid(); end if;
  if not exists(select 1 from unnest(array['id','internal_status']) f(name)
    where private.workspace_field_visible(p_org,'quotation',f.name) is not true) then
    select jsonb_build_object(
      'approved',count(*) filter(where q.internal_status='approved'),
      'rejected',count(*) filter(where q.internal_status='rejected'),
      'changes_requested',count(*) filter(where q.internal_status='changes_requested'))
      into v_result from public.quotations q where q.organization_id=p_org and q.deleted_at is null
        and private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false);
  end if;
  return v_result;
end; $$;
revoke all on function public.workspace_dashboard_quotation_approval_counts(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_quotation_approval_counts(uuid) to authenticated;