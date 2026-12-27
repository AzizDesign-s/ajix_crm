-- Branch planning counts only. Assignment cannot widen the caller's Lead record permissions.
create function public.workspace_branch_lead_counts(p_org uuid,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_scope public.record_scope;
  v_role uuid; v_super boolean;
  v_rows jsonb; v_more boolean; v_unassigned bigint;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'team','team.read',false)
    or not private.crm_allowed(p_org,'leads','leads.read',false)
    or not private.workspace_lead_branch_field_allowed(p_org,false) then return null; end if;
  select r.id,r.is_superuser into v_role,v_super
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
      and f.entity='lead' and f.access='hidden' and f.field in ('deleted_at','archived_at','converted_at')) then return null; end if;
  v_scope:=private.permission_scope(p_org,'leads.read');
  if v_scope is null or (p_branch is not null and not exists(select 1 from public.workspace_branches b
    where b.organization_id=p_org and b.id=p_branch)) then return null; end if;
  with candidates as materialized (
    select b.id,b.name from public.workspace_branches b where b.organization_id=p_org and (p_branch is null or b.id=p_branch)
    order by b.name,b.id limit 101
  ), branches as materialized (
    select c.id,c.name from candidates c order by c.name,c.id limit 100
  ), scoped as (
    select a.branch_id,count(*) n from public.leads l
    left join private.workspace_lead_branches a on a.organization_id=l.organization_id and a.lead_id=l.id
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null and l.converted_at is null
       and private.can_scope(p_org,'leads.read',l.owner_id)
       and (a.branch_id in (select id from branches) or (p_branch is null and a.branch_id is null))
    group by a.branch_id
  )
  select coalesce((select jsonb_agg(jsonb_build_object('branchId',b.id,'activeLeads',coalesce(s.n,0)) order by b.name,b.id)
    from branches b left join scoped s on s.branch_id=b.id),'[]'::jsonb),
    (select count(*)>100 from candidates),
    case when p_branch is null then coalesce((select n from scoped where branch_id is null),0) end
  into v_rows,v_more,v_unassigned;
  return jsonb_build_object('scope',v_scope,'branches',v_rows,'unassigned',v_unassigned,'hasMore',v_more);
end; $$;
revoke all on function public.workspace_branch_lead_counts(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_branch_lead_counts(uuid,uuid) to authenticated;

