-- Explicit recycling is a transition to a current active OPEN status only.
-- Reuse the guarded qualification transition; never create a duplicate lead,
-- clear its recorded disqualification reason, or change ownership.
create function public.workspace_recycle_lead(p_org uuid,p_lead uuid,p_target uuid,p_expected uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare item public.leads%rowtype; old_category text; target_category text;
begin
  if private.crm_allowed(p_org,'leads','leads.update',true) is not true then perform private.forbid(); end if;
  select * into item from public.leads where organization_id=p_org and id=p_lead and deleted_at is null and archived_at is null and converted_at is null and private.crm_can(p_org,'leads','leads.read',owner_id,false) is true and private.crm_can(p_org,'leads','leads.update',owner_id,true) is true for update;
  if not found or item.status_id is distinct from p_expected or private.crm_can(p_org,'leads','leads.read',item.owner_id,false) is not true or private.crm_can(p_org,'leads','leads.update',item.owner_id,true) is not true then return false; end if;
  select category into old_category from public.lead_statuses where organization_id=p_org and id=p_expected for share;
  select category into target_category from public.lead_statuses where organization_id=p_org and id=p_target and is_active for share;
  if old_category is distinct from 'unqualified' or target_category is distinct from 'open' then return false; end if;
  return public.workspace_move_lead_status(p_org,p_lead,p_expected,p_target,null,'en');
end;
$$;
revoke all on function public.workspace_recycle_lead(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_recycle_lead(uuid,uuid,uuid,uuid) to authenticated;