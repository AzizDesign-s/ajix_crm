-- Private reporting metadata. This graph is not consulted by CRM permissions.
alter table public.organization_memberships add constraint organization_memberships_org_id_key unique(organization_id,id);
create table private.workspace_reporting_managers (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null,
  manager_id uuid not null,
  primary key (organization_id,employee_id),
  foreign key (organization_id,employee_id) references public.organization_memberships(organization_id,id) on delete cascade,
  foreign key (organization_id,manager_id) references public.organization_memberships(organization_id,id) on delete cascade,
  check (employee_id <> manager_id)
);
alter table private.workspace_reporting_managers enable row level security;
revoke all on private.workspace_reporting_managers from public,anon,authenticated,service_role;
create index workspace_reporting_managers_manager_idx on private.workspace_reporting_managers (organization_id,manager_id);

create function private.may_edit_workspace_reporting_manager(p_org uuid,p_staff uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt())->>'aal','')='aal2'
   and private.crm_allowed(p_org,'team','team.read',false)
   and exists (
     select 1 from public.organization_memberships employee
     join public.organization_roles er on er.organization_id=p_org and er.id=employee.role_id
     join public.organizations o on o.id=p_org and o.status='active'
     join public.organization_memberships actor on actor.organization_id=p_org and actor.user_id=(select auth.uid())
     join public.organization_roles ar on ar.organization_id=p_org and ar.id=actor.role_id
     where employee.organization_id=p_org and employee.id=p_staff and employee.status='active' and employee.license_key='full'
       and actor.status='active' and actor.license_key='full' and actor.id<>employee.id
       and o.owner_user_id is distinct from employee.user_id
       and (ar.is_superuser or (not er.is_superuser and er.rank<ar.rank))
       and private.crm_can(p_org,'team','team.manage',employee.user_id,true)
   );
$$;

create function private.workspace_reporting_candidate(p_org uuid,p_staff uuid,p_candidate uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from public.organization_memberships m
   where m.organization_id=p_org and m.id=p_candidate and m.id<>p_staff
     and m.status='active' and m.license_key='full'
     and (m.user_id=(select auth.uid()) or private.crm_can(p_org,'team','team.manage',m.user_id,true))
 );
$$;

create function public.workspace_reporting_manager(p_org uuid,p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_edit boolean; v_result jsonb; v_candidates jsonb;
begin
 -- Reuse the employee profile's exact subject visibility check and AAL boundary.
 perform public.workspace_employee_card(p_org,p_staff);
 v_edit:=private.may_edit_workspace_reporting_manager(p_org,p_staff);
 select jsonb_build_object('id',case when v_edit then m.id end,'name',nullif(btrim(p.full_name),''))
 into v_result from private.workspace_reporting_managers relation
 join public.organization_memberships m on m.organization_id=p_org and m.id=relation.manager_id
 join public.organization_memberships subject on subject.organization_id=p_org and subject.id=relation.employee_id
 left join public.profiles p on p.id=m.user_id
 where relation.organization_id=p_org and relation.employee_id=p_staff
   and m.status='active' and m.license_key='full' and subject.status='active' and subject.license_key='full';
 if v_edit then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name nulls last,id),'[]')
   into v_candidates
   from (
     select m.id,nullif(btrim(p.full_name),'') as name
     from public.organization_memberships m left join public.profiles p on p.id=m.user_id
     where m.organization_id=p_org and private.workspace_reporting_candidate(p_org,p_staff,m.id)
     order by name nulls last,m.id limit 51
   ) as candidates;
 end if;
 return jsonb_build_object('manager',v_result,'editable',v_edit,'candidates',coalesce(v_candidates,'[]'));
end;
$$;

create function public.workspace_set_reporting_manager(p_org uuid,p_staff uuid,p_manager uuid,p_confirmed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_old uuid; v_cycle boolean; v_depth int; v_descendant_depth int;
begin
 if not private.may_edit_workspace_reporting_manager(p_org,p_staff) then perform private.forbid(); end if;
 if p_confirmed is distinct from true then raise exception 'Confirm reporting change' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 -- A persisted serial row also rejects stale REPEATABLE READ snapshots.
 insert into private.organization_admin_serialization(organization_id) values(p_org)
   on conflict(organization_id) do update set organization_id=excluded.organization_id;
 perform 1 from public.organization_memberships m where m.organization_id=p_org and m.id in (p_staff,p_manager)
   order by m.id for update;
 if not private.may_edit_workspace_reporting_manager(p_org,p_staff) then perform private.forbid(); end if;
 select manager_id into v_old from private.workspace_reporting_managers
   where organization_id=p_org and employee_id=p_staff;
 if p_manager is not null then
   if not private.workspace_reporting_candidate(p_org,p_staff,p_manager) then perform private.forbid(); end if;
   with recursive ancestors(id,depth) as (
     select p_manager,1
     union all
     select r.manager_id,a.depth+1 from ancestors a
       join private.workspace_reporting_managers r on r.organization_id=p_org and r.employee_id=a.id
       where a.depth<17
   )
   select bool_or(id=p_staff),max(depth) into v_cycle,v_depth from ancestors;
   if v_cycle or v_depth>16 then raise exception 'Reporting hierarchy would form a cycle or exceed 16 levels' using errcode='22023'; end if;
   with recursive descendants(id,depth) as (
     select p_staff,0
     union all
     select r.employee_id,d.depth+1 from descendants d
       join private.workspace_reporting_managers r on r.organization_id=p_org and r.manager_id=d.id
       where d.depth<17
   )
   select max(depth) into v_descendant_depth from descendants;
   if v_depth+v_descendant_depth>16 then raise exception 'Reporting hierarchy would exceed 16 levels' using errcode='22023'; end if;
 end if;
 if v_old is not distinct from p_manager then return; end if;
 if p_manager is null then
   delete from private.workspace_reporting_managers where organization_id=p_org and employee_id=p_staff;
 else
   insert into private.workspace_reporting_managers(organization_id,employee_id,manager_id) values(p_org,p_staff,p_manager)
     on conflict(organization_id,employee_id) do update set manager_id=excluded.manager_id;
 end if;
 perform private.log_audit('organization',p_org,'workspace.employee.reporting_manager_updated',
   'organization_membership',p_staff,'Reporting manager updated',jsonb_build_object('previous_manager_id',v_old,'manager_id',p_manager));
end;
$$;

-- Clearing active-only reporting relationships must not affect membership or record grants.
create function private.clear_inactive_workspace_reporting_manager()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='active' and old.license_key='full'
   and (new.status<>'active' or new.license_key<>'full') then
   delete from private.workspace_reporting_managers
     where organization_id=old.organization_id and (employee_id=old.id or manager_id=old.id);
 end if;
 return new;
end;
$$;
create trigger clear_inactive_workspace_reporting_manager
after update of status,license_key on public.organization_memberships
for each row execute function private.clear_inactive_workspace_reporting_manager();

revoke all on function private.may_edit_workspace_reporting_manager(uuid,uuid),
  private.workspace_reporting_candidate(uuid,uuid,uuid), private.clear_inactive_workspace_reporting_manager()
  from public,anon,authenticated,service_role;
revoke all on function public.workspace_reporting_manager(uuid,uuid),
  public.workspace_set_reporting_manager(uuid,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_reporting_manager(uuid,uuid),
  public.workspace_set_reporting_manager(uuid,uuid,uuid,boolean) to authenticated;
