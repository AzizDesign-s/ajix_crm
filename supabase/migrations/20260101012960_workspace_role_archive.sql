-- Reversible, unassigned custom-role archive. Existing memberships retain historical role references.
alter table public.organization_roles add column archived_at timestamptz;
grant select (archived_at,updated_at) on public.organization_roles to authenticated;

create function private.guard_archived_role_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare inactive boolean;
begin
  if tg_table_name='organization_memberships' then
    if tg_op='UPDATE' and old.role_id is not distinct from new.role_id and old.organization_id is not distinct from new.organization_id
      and new.status not in ('active','invited') then return new; end if;
  elsif tg_table_name='invitations' then
    if new.kind<>'organization' or new.status<>'pending' then return new; end if;
  else perform private.forbid(); end if;
  -- Serialize assignment with archival, including an attempted reactivation.
  select (r.archived_at is not null) into inactive from public.organization_roles r
    where r.organization_id=new.organization_id and r.id=new.role_id for key share;
  if not found or inactive then perform private.forbid('Archived or unavailable role cannot be assigned.'); end if;
  return new;
end; $$;
revoke all on function private.guard_archived_role_assignment() from public,anon,authenticated,service_role;
create trigger guard_archived_membership_role before insert or update of organization_id,role_id,status on public.organization_memberships
for each row execute function private.guard_archived_role_assignment();
create trigger guard_archived_invitation_role before insert or update of organization_id,role_id,status,kind on public.invitations
for each row execute function private.guard_archived_role_assignment();

create function public.workspace_role_archive(p_org uuid,p_role uuid,p_action text,p_expected timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.organization_roles; target public.organization_roles;
begin
  if p_action is null or p_action not in ('archive','restore') or p_expected is null then return jsonb_build_object('status','invalid'); end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  actor:=private.lock_role_policy_actor(p_org);
  select * into target from public.organization_roles where organization_id=p_org and id=p_role for update;
  if not found or target.is_system or target.is_superuser or target.id=actor.id
    or (not actor.is_superuser and target.rank>=actor.rank) then perform private.forbid(); end if;
  if target.updated_at is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
  if p_action='archive' then
    if target.archived_at is not null then return jsonb_build_object('status','stale'); end if;
    if exists(select 1 from public.organization_memberships where organization_id=p_org and role_id=p_role and status in ('active','invited'))
      or exists(select 1 from public.invitations where organization_id=p_org and role_id=p_role and status='pending')
    then return jsonb_build_object('status','in_use'); end if;
    update public.organization_roles set archived_at=clock_timestamp() where organization_id=p_org and id=p_role;
  else
    if target.archived_at is null then return jsonb_build_object('status','stale'); end if;
    update public.organization_roles set archived_at=null where organization_id=p_org and id=p_role;
  end if;
  perform private.log_audit('organization',p_org,'role.'||p_action,'organization_roles',p_role,null,jsonb_build_object('operation',p_action));
  return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_role_archive(uuid,uuid,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.workspace_role_archive(uuid,uuid,text,timestamptz) to authenticated;

-- Preserve historical roles and pending/revoked invitation history.
alter policy organization_roles_delete on public.organization_roles using (
  archived_at is null and not is_system and private.crm_allowed(organization_id,'roles','roles.manage',true)
  and private.can_delete_org_role_rank(organization_id,rank)
  and not exists(select 1 from public.organization_memberships m where m.role_id=organization_roles.id)
  and not exists(select 1 from public.invitations i where i.role_id=organization_roles.id)
);

create or replace function private.check_role_field_policy(p_org uuid,p_target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.organization_roles; v_target public.organization_roles;
begin
  v_actor := private.lock_role_policy_actor(p_org);
  select * into v_target from public.organization_roles where organization_id = p_org and id = p_target for update;
  if not found or v_target.is_superuser or v_target.archived_at is not null then perform private.forbid(); end if;
  if not v_actor.is_superuser then
    if v_target.rank >= v_actor.rank then perform private.forbid('You cannot modify a role at or above your own.'); end if;
    -- An omitted restriction is effective edit; inspect the resulting set, not only supplied rules.
    if exists (
      select 1 from public.field_permissions own
      left join public.field_permissions target on target.organization_id = p_org and target.role_id = p_target
        and target.entity = own.entity and target.field = own.field
      where own.organization_id = p_org and own.role_id = v_actor.id
        and (target.access is null or (own.access = 'hidden' and target.access <> 'hidden'))
    ) then perform private.forbid('You cannot grant field access beyond your own access.'); end if;
  end if;
end;
$$;

