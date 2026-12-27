-- Read-only workload totals for an already authorized employee-card view.
-- Counts use the existing activity action/record/field rules, not reporting hierarchy.
create function public.workspace_employee_workload(p_org uuid,p_membership uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare card jsonb; target uuid; tz text; as_of timestamptz:=statement_timestamp();
  period_start timestamptz; pending_count bigint; overdue_count bigint; completed_count bigint;
begin
  card:=public.workspace_employee_card(p_org,p_membership);
  if card->>'status' is distinct from 'active' or card->>'license' is distinct from 'full' then return null; end if;
  select m.user_id,o.timezone into target,tz from public.organization_memberships m join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and m.id=p_membership and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  if private.crm_can(p_org,'activities','activities.read',target,false) is not true
    or exists(select 1 from unnest(array['owner_id','type','status']) f(field)
       where private.workspace_field_visible(p_org,'activity',f.field) is not true) then return null; end if;
  period_start:=(((as_of at time zone tz)::date-29)::timestamp at time zone tz);
  select count(*) into pending_count from public.activities a where a.organization_id=p_org and a.owner_id=target
    and a.deleted_at is null and a.type='task' and a.status in ('open','in_progress');
  if private.workspace_field_visible(p_org,'activity','due_at') is true then
    select count(*) into overdue_count from public.activities a where a.organization_id=p_org and a.owner_id=target
      and a.deleted_at is null and a.type='task' and a.status in ('open','in_progress') and a.due_at<as_of;
  end if;
  if private.workspace_field_visible(p_org,'activity','completed_at') is true then
    select count(*) into completed_count from public.activities a where a.organization_id=p_org and a.owner_id=target
      and a.deleted_at is null and a.type='task' and a.status='completed' and a.completed_at>=period_start and a.completed_at<=as_of;
  end if;
  return jsonb_build_object('scope',card->>'scope','pending',pending_count,'overdue',overdue_count,'completed',completed_count);
end; $$;
revoke all on function public.workspace_employee_workload(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_employee_workload(uuid,uuid) to authenticated;
