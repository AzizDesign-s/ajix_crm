alter function public.save_role(uuid,uuid,text,text,int,jsonb) set schema private;
alter function public.save_field_permissions(uuid,uuid,jsonb) set schema private;
revoke all on function private.save_role(uuid,uuid,text,text,int,jsonb), private.save_field_permissions(uuid,uuid,jsonb) from public, anon, authenticated;

create function private.lock_role_policy_actor(p_org uuid)
returns public.organization_roles language plpgsql security definer set search_path = '' as $$
declare v_actor public.organization_roles;
begin
  if not private.crm_allowed(p_org, 'roles', 'roles.manage', true) then perform private.forbid(); end if;
  select r.* into v_actor from public.organization_memberships m join public.organization_roles r
    on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
    for share of m,r;
  if not found then perform private.forbid(); end if;
  return v_actor;
end;
$$;

create function private.check_role_field_policy(p_org uuid,p_target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.organization_roles; v_target public.organization_roles;
begin
  v_actor := private.lock_role_policy_actor(p_org);
  select * into v_target from public.organization_roles where organization_id = p_org and id = p_target for update;
  if not found or v_target.is_superuser then perform private.forbid(); end if;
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

create function public.save_role_with_fields(p_org uuid,p_role_id uuid,p_name text,p_description text,p_rank int,p_permissions jsonb,p_rules jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.lock_role_policy_actor(p_org);
  v_id := private.save_role(p_org,p_role_id,p_name,p_description,p_rank,p_permissions);
  perform private.save_field_permissions(p_org,v_id,p_rules);
  perform private.check_role_field_policy(p_org,v_id);
  return v_id;
end;
$$;

create function public.save_role(p_org uuid,p_role_id uuid,p_name text,p_description text,p_rank int,p_permissions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.lock_role_policy_actor(p_org);
  v_id := private.save_role(p_org,p_role_id,p_name,p_description,p_rank,p_permissions);
  perform private.check_role_field_policy(p_org,v_id);
  return v_id;
end;
$$;

create function public.save_field_permissions(p_org uuid,p_role_id uuid,p_rules jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor public.organization_roles; v_target public.organization_roles;
begin
  v_actor := private.lock_role_policy_actor(p_org);
  select * into v_target from public.organization_roles where organization_id = p_org and id = p_role_id for update;
  if not found or v_target.is_superuser or (not v_actor.is_superuser and v_target.rank >= v_actor.rank)
    then perform private.forbid(); end if;
  perform private.save_field_permissions(p_org,p_role_id,p_rules);
  perform private.check_role_field_policy(p_org,p_role_id);
end;
$$;

create function private.can_delete_org_role_rank(p_org uuid,p_rank int)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m join public.organization_roles r
      on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (r.is_superuser or r.rank > p_rank)
  );
$$;
revoke all on function private.can_delete_org_role_rank(uuid,int) from public, anon;
grant execute on function private.can_delete_org_role_rank(uuid,int) to authenticated;
revoke all on function private.lock_role_policy_actor(uuid), private.check_role_field_policy(uuid,uuid) from public, anon, authenticated;
alter policy organization_roles_delete on public.organization_roles using (
  not is_system and private.crm_allowed(organization_id,'roles','roles.manage',true)
  and private.can_delete_org_role_rank(organization_id,rank)
  and not exists (select 1 from public.organization_memberships m where m.role_id = organization_roles.id)
);
revoke all on function public.save_role_with_fields(uuid,uuid,text,text,int,jsonb,jsonb),
 public.save_role(uuid,uuid,text,text,int,jsonb),public.save_field_permissions(uuid,uuid,jsonb)
 from public, anon;
grant execute on function public.save_role_with_fields(uuid,uuid,text,text,int,jsonb,jsonb),
 public.save_role(uuid,uuid,text,text,int,jsonb),public.save_field_permissions(uuid,uuid,jsonb) to authenticated;

