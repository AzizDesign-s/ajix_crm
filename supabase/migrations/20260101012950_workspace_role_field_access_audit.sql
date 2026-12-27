-- Preserve the exact transactional role policy checks and audit actual effective field-access deltas.
create function private.workspace_role_field_snapshot(p_org uuid,p_role uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(entity||'.'||field,access),'{}'::jsonb)
  from public.field_permissions where organization_id=p_org and role_id=p_role;
$$;
create function private.audit_workspace_role_field_delta(p_org uuid,p_role uuid,p_before jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_after jsonb; v_delta jsonb;
begin
  v_after:=private.workspace_role_field_snapshot(p_org,p_role);
  select coalesce(jsonb_object_agg(k,jsonb_build_object('from',coalesce(p_before->>k,'edit'),'to',coalesce(v_after->>k,'edit'))),'{}'::jsonb)
    into v_delta from (select jsonb_object_keys(p_before) k union select jsonb_object_keys(v_after) k) keys
    where coalesce(p_before->>k,'edit') is distinct from coalesce(v_after->>k,'edit');
  if v_delta<>'{}'::jsonb then
    perform private.log_audit('organization',p_org,'role.field_access_changed','organization_roles',p_role,null,
      jsonb_build_object('field_access',v_delta));
  end if;
end; $$;
revoke all on function private.workspace_role_field_snapshot(uuid,uuid),private.audit_workspace_role_field_delta(uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;

create or replace function public.save_role_with_fields(p_org uuid,p_role_id uuid,p_name text,p_description text,p_rank int,p_permissions jsonb,p_rules jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_before jsonb; v_fields_before jsonb;
begin
  perform private.lock_role_policy_actor(p_org);
  if p_role_id is not null then
    perform 1 from public.organization_roles where organization_id=p_org and id=p_role_id for update;
  end if;
  v_before:=private.workspace_role_grant_snapshot(p_org,p_role_id);
  v_fields_before:=private.workspace_role_field_snapshot(p_org,p_role_id);
  v_id:=private.save_role(p_org,p_role_id,p_name,p_description,p_rank,p_permissions);
  perform private.save_field_permissions(p_org,v_id,p_rules);
  perform private.check_role_field_policy(p_org,v_id);
  perform private.audit_workspace_role_grant_delta(p_org,v_id,v_before);
  perform private.audit_workspace_role_field_delta(p_org,v_id,v_fields_before);
  return v_id;
end; $$;

create or replace function public.save_field_permissions(p_org uuid,p_role_id uuid,p_rules jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_actor public.organization_roles; v_target public.organization_roles; v_before jsonb;
begin
  v_actor:=private.lock_role_policy_actor(p_org);
  select * into v_target from public.organization_roles where organization_id=p_org and id=p_role_id for update;
  if not found or v_target.is_superuser or (not v_actor.is_superuser and v_target.rank>=v_actor.rank)
    then perform private.forbid(); end if;
  v_before:=private.workspace_role_field_snapshot(p_org,p_role_id);
  perform private.save_field_permissions(p_org,p_role_id,p_rules);
  perform private.check_role_field_policy(p_org,p_role_id);
  perform private.audit_workspace_role_field_delta(p_org,p_role_id,v_before);
end; $$;
