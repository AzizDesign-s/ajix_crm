-- Reversible team lifecycle: preserve membership, invitations and historical targets.
alter table public.teams add column archived_at timestamptz;
grant select (archived_at,updated_at) on public.teams to authenticated;
revoke insert,update,delete on public.teams from authenticated;
revoke insert (organization_id,name,description,leader_id,department_id),update (name,description,leader_id,department_id) on public.teams from authenticated;

create function public.workspace_team_lifecycle(p_org uuid,p_operation text,p_team uuid default null,p_expected timestamptz default null,p_name text default null,p_description text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.teams; actor_team uuid; actor_scope public.record_scope; cleaned text; detail text; changed uuid; current_month date;
begin
 if coalesce((select auth.jwt())->>'aal','') <> 'aal2'
   or private.crm_allowed(p_org,'team','team.read',false) is not true
   or private.crm_allowed(p_org,'team','team.manage',true) is not true then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if private.crm_allowed(p_org,'team','team.manage',true) is not true then perform private.forbid(); end if;
 actor_scope:=private.permission_scope(p_org,'team.manage');
 select m.team_id into actor_team from public.organization_memberships m
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
 if not found then perform private.forbid(); end if;
 if actor_scope is distinct from 'all'::public.record_scope and
   (p_operation is distinct from 'edit' or actor_scope is distinct from 'team'::public.record_scope or actor_team is null or actor_team is distinct from p_team)
 then perform private.forbid(); end if;
 if p_operation='create' then
  if p_team is not null or p_expected is not null then return jsonb_build_object('status','invalid'); end if;
 else
  if p_operation is null or p_operation not in ('edit','archive','restore') or p_team is null or p_expected is null then return jsonb_build_object('status','invalid'); end if;
  select * into target from public.teams where organization_id=p_org and id=p_team for update;
  if not found then perform private.forbid(); end if;
  if target.updated_at is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
 end if;
 if p_operation in ('create','edit') then
  cleaned:=btrim(coalesce(p_name,'')); detail:=nullif(btrim(p_description),'');
  if char_length(cleaned) not between 1 and 80 or char_length(coalesce(detail,''))>300 or (p_operation='edit' and target.archived_at is not null) then return jsonb_build_object('status','invalid'); end if;
  begin
   if p_operation='create' then
    insert into public.teams(organization_id,name,description) values(p_org,cleaned,detail) returning id into changed;
   else
    if (target.name,target.description) is not distinct from (cleaned,detail) then return jsonb_build_object('status','saved'); end if;
    update public.teams set name=cleaned,description=detail where organization_id=p_org and id=p_team returning id into changed;
   end if;
  exception when unique_violation then return jsonb_build_object('status','duplicate'); end;
 elsif p_operation='archive' then
  if target.archived_at is not null or p_name is not null or p_description is not null then return jsonb_build_object('status','invalid'); end if;
  if target.leader_id is not null or exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.team_id=p_team and m.status in ('active','invited'))
    or exists(select 1 from public.invitations i where i.organization_id=p_org and i.team_id=p_team and i.status='pending')
  then return jsonb_build_object('status','in_use'); end if;
  select month_start into current_month from private.workspace_sales_target_period(p_org);
  if current_month is null or exists(select 1 from private.workspace_team_sales_targets s where s.organization_id=p_org and s.team_id=p_team and s.month_start>=current_month)
   then return jsonb_build_object('status','target_in_use'); end if;
  update public.teams set archived_at=clock_timestamp() where organization_id=p_org and id=p_team returning id into changed;
 else
  if target.archived_at is null or p_name is not null or p_description is not null then return jsonb_build_object('status','invalid'); end if;
  update public.teams set archived_at=null where organization_id=p_org and id=p_team returning id into changed;
 end if;
 perform private.log_audit('organization',p_org,'team.'||p_operation,'teams',changed,'Workspace team changed',jsonb_build_object('operation',p_operation));
 return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_team_lifecycle(uuid,text,uuid,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_team_lifecycle(uuid,text,uuid,timestamptz,text,text) to authenticated;

-- Serialize new assignments against archiving, preserving deactivated historical references.
create function private.guard_archived_team_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
 if new.team_id is null then return new; end if;
 if tg_table_name='organization_memberships' and tg_op='UPDATE' and new.organization_id=old.organization_id
  and new.team_id is not distinct from old.team_id and (to_jsonb(new)->>'status'=to_jsonb(old)->>'status' or to_jsonb(new)->>'status'='deactivated') then return new; end if;
 if tg_table_name='invitations' and to_jsonb(new)->>'status'<>'pending' then return new; end if;
 select t.archived_at into archived from public.teams t where t.organization_id=new.organization_id and t.id=new.team_id for share;
 if not found or archived is not null then perform private.forbid('Archived or unavailable team.'); end if;
 return new;
end; $$;
revoke all on function private.guard_archived_team_assignment() from public,anon,authenticated,service_role;
create trigger membership_guard_archived_team before insert or update of organization_id,team_id,status on public.organization_memberships
for each row execute function private.guard_archived_team_assignment();
create trigger invitation_guard_archived_team before insert or update of organization_id,team_id,status on public.invitations
for each row execute function private.guard_archived_team_assignment();
create trigger sales_target_guard_archived_team before insert or update on private.workspace_team_sales_targets
for each row execute function private.guard_archived_team_assignment();
create or replace function private.may_manage_team_leader(p_org uuid,p_team uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt())->>'aal','')='aal2'
   and private.crm_allowed(p_org,'team','team.read',false)
   and private.crm_allowed(p_org,'team','team.manage',true)
   and exists (
     select 1 from public.teams t
     join public.organizations o on o.id=p_org and o.status='active'
     join public.organization_memberships actor on actor.organization_id=p_org and actor.user_id=(select auth.uid())
     where t.organization_id=p_org and t.id=p_team and t.archived_at is null and actor.status='active' and actor.license_key='full'
       and (private.permission_scope(p_org,'team.manage')='all' or
            (private.permission_scope(p_org,'team.manage')='team' and actor.team_id=p_team))
       and (t.leader_id is null or private.team_leader_member_allowed(p_org,p_team,t.leader_id,false)
         or (private.permission_scope(p_org,'team.manage')='all'
           and not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=t.leader_id)))
   );
$$;


create or replace function private.workspace_sales_target_teams(p_org uuid)
returns table(id uuid,name text)
language sql stable security definer set search_path='' as $$
 select t.id,t.name
 from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 join public.teams t on t.organization_id=m.organization_id
 where m.organization_id=p_org and t.archived_at is null and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  and private.crm_allowed(p_org,'reports','reports.read',false)
  and private.crm_allowed(p_org,'deals','deals.read',false)
  and private.permission_scope(p_org,'reports.read') in ('team','all')
  and private.permission_scope(p_org,'deals.read') in ('team','all')
  and (r.is_superuser or not exists(
   select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id and f.entity='deal'
    and f.field in ('value','currency','owner_id','status','won_at') and f.access='hidden'))
  and (
    (private.crm_allowed(p_org,'team','team.manage',false)
      and private.permission_scope(p_org,'reports.read')='all' and private.permission_scope(p_org,'deals.read')='all')
    or (m.team_id=t.id and (t.leader_id=m.user_id or private.crm_allowed(p_org,'team','team.manage',false)))
  );
$$;
