-- Reporting only: Branch membership is not CRM record ownership/access.
create function public.workspace_branch_membership_summary(p_org uuid,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_scope public.record_scope;
  v_rows jsonb;
  v_more boolean;
  v_unassigned bigint;
begin
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'team','team.read',false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full') then perform private.forbid(); end if;
  v_scope:=private.permission_scope(p_org,'team.read');
  if v_scope is null then perform private.forbid(); end if;
  if p_branch is not null and not exists(
    select 1 from public.workspace_branches b where b.organization_id=p_org and b.id=p_branch
  ) then return null; end if;

  with candidates as materialized (
    select b.id,b.name from public.workspace_branches b
    where b.organization_id=p_org and (p_branch is null or b.id=p_branch)
    order by b.name,b.id limit 101
  ), listed as (
    select c.id,c.name from candidates c order by c.name,c.id limit 100
  )
  select coalesce((select jsonb_agg(jsonb_build_object('branchId',b.id,'activeMembers',counts.total) order by b.name,b.id)
    from listed b cross join lateral (
      select count(*) total from public.organization_memberships m
      where m.organization_id=p_org and m.branch_id=b.id and m.status='active'
        and private.can_scope(p_org,'team.read',m.user_id)
    ) counts),'[]'::jsonb),(select count(*)>100 from candidates)
  into v_rows,v_more;

  if p_branch is null then
    select count(*) into v_unassigned from public.organization_memberships m
    where m.organization_id=p_org and m.branch_id is null and m.status='active'
      and private.can_scope(p_org,'team.read',m.user_id);
  end if;
  return jsonb_build_object('scope',v_scope,'branches',v_rows,'unassigned',v_unassigned,'hasMore',v_more);
end; $$;
revoke all on function public.workspace_branch_membership_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_branch_membership_summary(uuid,uuid) to authenticated;


