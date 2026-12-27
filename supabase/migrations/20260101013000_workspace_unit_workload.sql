-- Count-only team/department task workload from the existing scoped activity workflow.
create function public.workspace_unit_workload(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare team_scope public.record_scope; activity_scope public.record_scope; actor_team uuid; current_scope text; tz text; since timestamptz; as_of timestamptz:=statement_timestamp();
 can_team boolean; can_department boolean; show_due boolean; show_completed boolean; result jsonb;
begin
 if private.crm_allowed(p_org,'team','team.read',false) is not true
   or private.crm_allowed(p_org,'activities','activities.read',false) is not true then perform private.forbid(); end if;
 team_scope:=private.permission_scope(p_org,'team.read');
 activity_scope:=private.permission_scope(p_org,'activities.read');
 if team_scope not in ('team','all') or activity_scope not in ('team','all') or team_scope is null or activity_scope is null then perform private.forbid(); end if;
 select m.team_id,o.timezone into actor_team,tz from public.organization_memberships m join public.organizations o on o.id=m.organization_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 current_scope:=case when team_scope='all' and activity_scope='all' then 'all' else 'team' end;
 if current_scope='team' and actor_team is null then perform private.forbid(); end if;
 if exists(select 1 from unnest(array['owner_id','type','status']) f(field) where private.workspace_field_visible(p_org,'activity',f.field) is not true) then return null; end if;
 can_team:=private.workspace_field_visible(p_org,'employee','team_id');
 can_department:=current_scope='all' and private.workspace_field_visible(p_org,'employee','department_id');
 if not can_team and not can_department then return null; end if;
 show_due:=private.workspace_field_visible(p_org,'activity','due_at');
 show_completed:=private.workspace_field_visible(p_org,'activity','completed_at');
 since:=(((as_of at time zone tz)::date-29)::timestamp at time zone tz);
 with groups as (
   select 'team'::text kind,t.id,t.name from public.teams t where can_team and t.organization_id=p_org and t.archived_at is null and (current_scope='all' or t.id=actor_team)
   union all
   select 'department'::text,d.id,d.name from public.departments d where can_department and d.organization_id=p_org and d.archived_at is null
 ), eligible as (
   select g.* from groups g where not exists(
    select 1 from public.organization_memberships m where m.organization_id=p_org and m.status='active' and m.license_key='full'
      and (case when g.kind='team' then m.team_id else m.department_id end)=g.id
      and private.crm_can(p_org,'activities','activities.read',m.user_id,false) is not true)
 ), bounded as (
   select * from eligible order by kind,name,id limit 101
 ), totals as (
   select g.kind,g.id,g.name,
     count(a.id) filter(where a.status in ('open','in_progress')) pending,
     case when show_due then count(a.id) filter(where a.status in ('open','in_progress') and a.due_at<as_of) end overdue,
     case when show_completed then count(a.id) filter(where a.status='completed' and a.completed_at>=since and a.completed_at<=as_of) end completed
   from (select * from bounded order by kind,name,id limit 100) g
   left join public.organization_memberships m on m.organization_id=p_org and m.status='active' and m.license_key='full' and (case when g.kind='team' then m.team_id else m.department_id end)=g.id
   left join public.activities a on a.organization_id=p_org and a.owner_id=m.user_id and a.deleted_at is null and a.type='task' and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
   group by g.kind,g.id,g.name
 )
 select jsonb_build_object('scope',current_scope,'rows',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'id',id,'name',name,'pending',pending,'overdue',overdue,'completed',completed) order by kind,name,id) from totals),'[]'::jsonb),'more',(select count(*)>100 from bounded)) into result;
 return result;
end; $$;
revoke all on function public.workspace_unit_workload(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_unit_workload(uuid) to authenticated;