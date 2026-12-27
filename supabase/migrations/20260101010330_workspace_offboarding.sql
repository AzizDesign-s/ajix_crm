-- Reassign only documented work items, preserving creator/history fields.
create function public.complete_workspace_offboarding(p_org uuid,p_member uuid,p_recipient uuid,p_confirm boolean)
returns jsonb
language plpgsql volatile security definer set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_departing public.organization_memberships%rowtype;
  v_recipient public.organization_memberships%rowtype;
  v_recipient_is_admin boolean;
  v_entity text;
  v_filter text;
  v_count bigint;
  v_counts jsonb := '{}'::jsonb;
begin
  -- Atomic bulk work is intentionally narrower than single-row Team edits.
  if v_actor is null or p_confirm is not true or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or not private.crm_allowed(p_org,'team','team.manage',true) then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  if not private.crm_allowed(p_org,'team','team.manage',true) or not exists(
    select 1 from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full' and r.is_superuser
  ) then perform private.forbid(); end if;

  select * into v_departing from public.organization_memberships m
    where m.organization_id=p_org and m.id=p_member and m.status='active' for update;
  if not found or v_departing.user_id=v_actor then perform private.forbid(); end if;
  select * into v_recipient from public.organization_memberships m
    where m.organization_id=p_org and m.id=p_recipient and m.status='active' and m.license_key='full' for share;
  if not found or v_recipient.id=v_departing.id then perform private.fail('Choose a different active full-license workspace member.'); end if;
  if exists(select 1 from public.organizations where id=p_org and owner_user_id=v_departing.user_id)
    then perform private.fail('Transfer workspace ownership first.'); end if;
  select r.is_superuser into v_recipient_is_admin from public.organization_roles r
    where r.organization_id=p_org and r.id=v_recipient.role_id;

  -- Do not claim these work items were transferred. Resolve them first.
  if exists (
    select 1 from public.quotations where organization_id=p_org and owner_id=v_departing.user_id
      and deleted_at is null and customer_status not in ('accepted','declined','expired')
    union all select 1 from public.products where organization_id=p_org and owner_id=v_departing.user_id and deleted_at is null and status='active'
    union all select 1 from public.campaigns where organization_id=p_org and owner_id=v_departing.user_id and status<>'completed'
    union all select 1 from public.web_forms where organization_id=p_org and default_owner_id=v_departing.user_id and is_active
    union all select 1 from public.meta_page_connections where organization_id=p_org and default_owner_id=v_departing.user_id and is_active
  ) then perform private.fail('Resolve active quotations, catalog, campaigns or intake ownership before offboarding.'); end if;

  foreach v_entity in array array['leads','contacts','companies','deals','activities'] loop
    v_filter := case when v_entity='activities' then 'deleted_at is null and status in (''open'',''in_progress'')' else 'deleted_at is null' end;
    execute format('select count(*) from public.%I where organization_id=$1 and owner_id=$2 and %s',v_entity,v_filter)
      into v_count using p_org,v_departing.user_id;
    if v_count > 0 then
      if not private.crm_can(p_org,v_entity,v_entity||'.update',v_departing.user_id,true)
        or not private.crm_can(p_org,v_entity,v_entity||'.read',v_departing.user_id,false)
        or (not v_recipient_is_admin and not exists(
          select 1 from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=v_recipient.role_id
            and rp.permission_key=v_entity||'.read'
        )) then perform private.forbid(); end if;
      execute format('update public.%I set owner_id=$1 where organization_id=$2 and owner_id=$3 and %s',v_entity,v_filter)
        using v_recipient.user_id,p_org,v_departing.user_id;
      get diagnostics v_count=row_count;
    end if;
    v_counts := v_counts || jsonb_build_object(v_entity,v_count);
  end loop;

  -- Existing membership RPC rechecks rank, owner and last-active-admin rules.
  perform public.update_membership(v_departing.id,'{"status":"deactivated"}'::jsonb);
  perform private.log_audit('organization',p_org,'workspace.member_offboarded','organization_memberships',
    v_departing.id,'Workspace membership deactivated and supported records reassigned',
    jsonb_build_object('recipient_membership',v_recipient.id,'counts',v_counts));
  return v_counts;
end;
$$;
revoke all on function public.complete_workspace_offboarding(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.complete_workspace_offboarding(uuid,uuid,uuid,boolean) to authenticated;

-- Coordinate new owner assignments with the offboarding membership row lock.
-- Unchanged/history rows and existing non-member assignment semantics are not changed.
create function private.guard_offboarded_record_assignment()
returns trigger
language plpgsql volatile security definer set search_path=''
as $$
declare v_status public.membership_status;
begin
  if new.owner_id is null then return new; end if;
  if tg_op='UPDATE' and new.owner_id is not distinct from old.owner_id and new.organization_id=old.organization_id then return new; end if;
  select m.status into v_status from public.organization_memberships m
    where m.organization_id=new.organization_id and m.user_id=new.owner_id for share;
  if v_status='deactivated' then perform private.fail('A deactivated workspace member cannot own new assignments.'); end if;
  return new;
end;
$$;
revoke all on function private.guard_offboarded_record_assignment() from public, anon, authenticated;
do $$
declare entity text;
begin
  foreach entity in array array['leads','contacts','companies','deals','activities'] loop
    execute format('create trigger zz_guard_offboarded_assignment before insert or update of owner_id,organization_id on public.%I
                    for each row execute function private.guard_offboarded_record_assignment()',entity);
  end loop;
end;
$$;
