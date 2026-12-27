-- Team leadership is labeling metadata only; the permissions model never reads teams.leader_id.
create function private.team_leader_member_allowed(p_org uuid,p_team uuid,p_user uuid,p_require_active boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
   select 1 from public.organization_memberships actor
   join public.organization_roles actor_role on actor_role.organization_id=p_org and actor_role.id=actor.role_id
   join public.organization_memberships member on member.organization_id=p_org and member.user_id=p_user
   join public.organization_roles member_role on member_role.organization_id=p_org and member_role.id=member.role_id
   where actor.organization_id=p_org and actor.user_id=(select auth.uid()) and actor.status='active' and actor.license_key='full'
     and (not p_require_active or (member.team_id=p_team and member.status='active' and member.license_key='full'))
     and (member.id=actor.id or actor_role.is_superuser or
          (not member_role.is_superuser and member_role.rank<actor_role.rank))
 );
$$;

create function private.may_manage_team_leader(p_org uuid,p_team uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt())->>'aal','')='aal2'
   and private.crm_allowed(p_org,'team','team.read',false)
   and private.crm_allowed(p_org,'team','team.manage',true)
   and exists (
     select 1 from public.teams t
     join public.organizations o on o.id=p_org and o.status='active'
     join public.organization_memberships actor on actor.organization_id=p_org and actor.user_id=(select auth.uid())
     where t.organization_id=p_org and t.id=p_team and actor.status='active' and actor.license_key='full'
       and (private.permission_scope(p_org,'team.manage')='all' or
            (private.permission_scope(p_org,'team.manage')='team' and actor.team_id=p_team))
       and (t.leader_id is null or private.team_leader_member_allowed(p_org,p_team,t.leader_id,false)
         or (private.permission_scope(p_org,'team.manage')='all'
           and not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=t.leader_id)))
   );
$$;

create function public.workspace_leader_manageable_teams(p_org uuid)
returns uuid[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(x.id),'{}') from (
   select t.id from public.teams t where t.organization_id=p_org and private.may_manage_team_leader(p_org,t.id)
   order by t.name,t.id limit 250
 ) x;
$$;

create function public.workspace_team_leadership(p_org uuid,p_team uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if not private.may_manage_team_leader(p_org,p_team) then perform private.forbid(); end if;
 select jsonb_build_object('team',t.name,'current',t.leader_id is not null,'leader_id',
   case when private.team_leader_member_allowed(p_org,p_team,t.leader_id,true) then t.leader_id end,
   'leader_name',(select nullif(btrim(p.full_name),'') from public.profiles p where p.id=t.leader_id
     and exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=p.id)),
   'candidates',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name nulls last,c.id)
     from (
       select m.user_id as id,nullif(btrim(p.full_name),'') as name from public.organization_memberships m
       left join public.profiles p on p.id=m.user_id
       where m.organization_id=p_org and m.team_id=p_team
         and private.team_leader_member_allowed(p_org,p_team,m.user_id,true)
       order by name nulls last,id limit 51
     ) c),'[]'))
 into v_result from public.teams t where t.organization_id=p_org and t.id=p_team;
 return v_result;
end;
$$;

create function public.workspace_set_team_leader(p_org uuid,p_team uuid,p_user uuid,p_confirm boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_old uuid;
begin
 if not private.may_manage_team_leader(p_org,p_team) then perform private.forbid(); end if;
 if p_confirm is distinct from true then raise exception 'Confirm the team leader change' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 select t.leader_id into v_old from public.teams t where t.organization_id=p_org and t.id=p_team for update;
 if not found then perform private.forbid(); end if;
 perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id in (p_user,v_old,(select auth.uid()))
   order by m.id for update;
 if not private.may_manage_team_leader(p_org,p_team) or
   (p_user is not null and not private.team_leader_member_allowed(p_org,p_team,p_user,true))
 then perform private.forbid(); end if;
 if v_old is not distinct from p_user then return; end if;
 update public.teams set leader_id=p_user where organization_id=p_org and id=p_team;
 perform private.log_audit('organization',p_org,'workspace.team.leader_updated','teams',p_team,'Team leader updated',
   jsonb_build_object('previous_leader_id',v_old,'leader_id',p_user));
end;
$$;

-- Check the effective restricted role, not a client-settable flag. Trusted
-- table-owner/service maintenance remains supported; authenticated app clients use the gated RPC.
create function private.guard_team_leader_assignment()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_changed boolean;
begin
 if tg_op='INSERT' then v_changed:=new.leader_id is not null;
 else v_changed:=new.leader_id is distinct from old.leader_id; end if;
 if v_changed and current_user <> 'service_role' and not exists (
   select 1 from pg_catalog.pg_class c where c.oid=tg_relid and c.relowner=(current_user::regrole)::oid
 ) then raise exception 'Team leader can only be changed through its workspace settings action' using errcode='42501';
 end if;
 return new;
end;
$$;
create trigger teams_leader_assignment_guard before insert or update of leader_id on public.teams
  for each row execute function private.guard_team_leader_assignment();

revoke all on function private.team_leader_member_allowed(uuid,uuid,uuid,boolean),
  private.may_manage_team_leader(uuid,uuid),private.guard_team_leader_assignment()
  from public,anon,authenticated,service_role;
revoke all on function public.workspace_leader_manageable_teams(uuid),public.workspace_team_leadership(uuid,uuid),
  public.workspace_set_team_leader(uuid,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_leader_manageable_teams(uuid),public.workspace_team_leadership(uuid,uuid),
  public.workspace_set_team_leader(uuid,uuid,uuid,boolean) to authenticated;
