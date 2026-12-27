-- Customer administrator may remove an accepted restricted membership, but never enable or change commercial terms.
-- Serialize new operational responsibility and reopens with the restricted-member owner fence.
create function private.workspace_restricted_departure_work(p_table text,p_org uuid,p_row jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select case p_table
    when 'campaigns' then p_row->>'status'<>'completed'
    when 'web_forms' then p_row->>'is_active'='true'
    when 'meta_page_connections' then p_row->>'is_active'='true'
    when 'quotations' then p_row->>'deleted_at' is null and p_row->>'customer_status' not in ('accepted','declined','expired')
    else private.restricted_record_needs_owner(p_table,p_org,p_row)
  end;
$$;
revoke all on function private.workspace_restricted_departure_work(text,uuid,jsonb) from public,anon,authenticated,service_role;

create function private.guard_restricted_departure_assignment()
returns trigger language plpgsql volatile security definer set search_path='' as $$
declare v_row jsonb:=to_jsonb(new); v_old jsonb; v_owner uuid; v_old_owner uuid; v_status public.membership_status;
begin
  v_owner:=coalesce(v_row->>'owner_id',v_row->>'default_owner_id')::uuid;
  if v_owner is null or not private.workspace_restricted_departure_work(tg_table_name,new.organization_id,v_row)
    then return new; end if;
  if tg_op='UPDATE' then
    v_old:=to_jsonb(old);
    v_old_owner:=coalesce(v_old->>'owner_id',v_old->>'default_owner_id')::uuid;
    if v_owner is not distinct from v_old_owner and new.organization_id=old.organization_id
      and private.workspace_restricted_departure_work(tg_table_name,old.organization_id,v_old) then return new; end if;
  end if;
  perform private.fence_restricted_owner_work(new.organization_id,v_owner);
  select m.status into v_status from public.organization_memberships m
    where m.organization_id=new.organization_id and m.user_id=v_owner for share nowait;
  if v_status='deactivated' then perform private.fail('A deactivated workspace member cannot receive active work.'); end if;
  return new;
end;
$$;
revoke all on function private.guard_restricted_departure_assignment() from public,anon,authenticated,service_role;
do $$
declare entity text;
begin
  foreach entity in array array['leads','deals','quotations','contacts','companies','products','activities','campaigns','web_forms','meta_page_connections'] loop
    execute format('create trigger zzz_guard_restricted_departure before insert or update on public.%I for each row execute function private.guard_restricted_departure_assignment()',entity);
  end loop;
end;
$$;

create function private.workspace_restricted_departure_blocked(p_org uuid,p_member uuid,p_owner uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.leads t where t.organization_id=p_org and t.owner_id=p_owner and private.workspace_restricted_departure_work('leads',p_org,to_jsonb(t))
    union all select 1 from public.deals t where t.organization_id=p_org and t.owner_id=p_owner and private.workspace_restricted_departure_work('deals',p_org,to_jsonb(t))
    union all select 1 from public.quotations t where t.organization_id=p_org and t.owner_id=p_owner and private.workspace_restricted_departure_work('quotations',p_org,to_jsonb(t))
    union all select 1 from public.contacts t where t.organization_id=p_org and t.owner_id=p_owner and t.deleted_at is null
    union all select 1 from public.companies t where t.organization_id=p_org and t.owner_id=p_owner and t.deleted_at is null
    union all select 1 from public.products t where t.organization_id=p_org and t.owner_id=p_owner and t.deleted_at is null and t.status='active'
    union all select 1 from public.activities t where t.organization_id=p_org and t.owner_id=p_owner and t.deleted_at is null and t.status in ('open','in_progress')
    union all select 1 from public.campaigns t where t.organization_id=p_org and t.owner_id=p_owner and t.status<>'completed'
    union all select 1 from public.web_forms t where t.organization_id=p_org and t.default_owner_id=p_owner and t.is_active
    union all select 1 from public.meta_page_connections t where t.organization_id=p_org and t.default_owner_id=p_owner and t.is_active
    union all select 1 from public.teams t where t.organization_id=p_org and t.leader_id=p_owner
    union all select 1 from public.departments t where t.organization_id=p_org and t.head_membership_id=p_member and t.archived_at is null
  );
$$;
revoke all on function private.workspace_restricted_departure_blocked(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_preview_restricted_member_revoke(p_org uuid,p_member uuid,p_expected_license text)
returns text language plpgsql volatile security definer set search_path='' as $$
declare m public.organization_memberships%rowtype;
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  if p_expected_license is null or p_expected_license not in ('lite','billing') then return 'unavailable'; end if;
  select * into m from public.organization_memberships where organization_id=p_org and id=p_member;
  if not found then return 'unavailable'; end if;
  if m.status<>'active' or m.license_key<>p_expected_license then return 'conflict'; end if;
  if m.user_id=(select auth.uid()) or exists(select 1 from public.organizations where id=p_org and owner_user_id=m.user_id)
    or exists(select 1 from public.organization_roles where organization_id=p_org and id=m.role_id and (is_superuser or rank>=100))
    then return 'protected_member'; end if;
  if private.workspace_restricted_departure_blocked(p_org,m.id,m.user_id) then return 'work_reassignment_required'; end if;
  return 'ready';
end;
$$;

create function public.workspace_revoke_restricted_member(p_org uuid,p_member uuid,p_expected_license text,p_confirm boolean)
returns text language plpgsql volatile security definer set search_path='' as $$
declare m public.organization_memberships%rowtype; o public.organizations%rowtype; r public.organization_roles%rowtype;
  grant_row private.restricted_member_licenses%rowtype; target_user uuid;
begin
  perform private.workspace_restricted_inviter_proof(p_org,false);
  if p_confirm is not true or p_expected_license is null or p_expected_license not in ('lite','billing') then return 'unavailable'; end if;
  select user_id into target_user from public.organization_memberships where organization_id=p_org and id=p_member;
  if not found then return 'unavailable'; end if;
  perform private.advance_organization_seat_generation(p_org);
  begin
    perform private.workspace_restricted_inviter_proof(p_org,true);
    select * into o from public.organizations where id=p_org for share nowait;
    if not found then return 'unavailable'; end if;
    perform private.fence_restricted_owner_work(p_org,target_user);
    select * into m from public.organization_memberships
      where organization_id=p_org and id=p_member and user_id=target_user for update nowait;
    if not found or m.status<>'active' or m.license_key<>p_expected_license then return 'conflict'; end if;
    select * into r from public.organization_roles where organization_id=p_org and id=m.role_id for share nowait;
    if not found then return 'unavailable'; end if;
    if m.user_id=(select auth.uid()) or m.user_id=o.owner_user_id or r.is_superuser or r.rank>=100 then return 'protected_member'; end if;
    if private.workspace_restricted_departure_blocked(p_org,m.id,m.user_id) then return 'work_reassignment_required'; end if;
    select * into grant_row from private.restricted_member_licenses where membership_id=m.id for update nowait;
    if not found or grant_row.license_key<>m.license_key then return 'unavailable'; end if;
    -- Existing transaction-bound membership lifecycle; release the assigned class, not contracted quantities.
    insert into private.restricted_membership_change_tickets(membership_id,tx,prior_license,next_license,next_status)
      values(m.id,pg_current_xact_id(),m.license_key,'full','deactivated');
    update public.organization_memberships set license_key='full',status='deactivated',deactivated_at=statement_timestamp()
      where id=m.id and organization_id=p_org;
    delete from private.restricted_membership_change_tickets where membership_id=m.id;
    delete from private.workspace_lite_assignment_grants where membership_id=m.id;
    delete from private.workspace_billing_reader_grants where membership_id=m.id;
    delete from private.restricted_member_licenses where membership_id=m.id;
    perform private.log_audit('organization',p_org,'workspace.restricted_membership_revoked','organization_memberships',m.id,null,
      jsonb_build_object('prior',m.license_key,'next','full','status','deactivated','subscription_id',grant_row.subscription_id,
        'version',grant_row.package_version_id,'approved_at',grant_row.approved_at,'assigned_by',grant_row.assigned_by,'assigned_at',grant_row.assigned_at));
    return 'revoked';
  exception when lock_not_available then return 'conflict';
  end;
end;
$$;
revoke all on function public.workspace_preview_restricted_member_revoke(uuid,uuid,text),
  public.workspace_revoke_restricted_member(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_preview_restricted_member_revoke(uuid,uuid,text),
  public.workspace_revoke_restricted_member(uuid,uuid,text,boolean) to authenticated;

-- Department reactivation and new leadership assignments must also serialize
-- against removal. Existing archived historical leadership remains unchanged.
create function private.guard_restricted_departure_leadership()
returns trigger language plpgsql volatile security definer set search_path='' as $$
declare v_row jsonb:=to_jsonb(new); v_old jsonb; v_owner uuid; v_target uuid; v_status public.membership_status;
begin
  if tg_op='UPDATE' then v_old:=to_jsonb(old); end if;
  if tg_table_name='departments' then
    if v_row->>'archived_at' is not null or v_row->>'head_membership_id' is null then return new; end if;
    if tg_op='UPDATE' and new.organization_id=old.organization_id
      and v_old->>'archived_at' is null and v_row->>'head_membership_id'=v_old->>'head_membership_id'
      then return new; end if;
    v_target:=(v_row->>'head_membership_id')::uuid;
    select user_id into v_owner from public.organization_memberships where organization_id=new.organization_id and id=v_target;
    if not found then perform private.fail('The department head must belong to this workspace.'); end if;
  else
    v_owner:=(v_row->>'leader_id')::uuid;
    if v_owner is null then return new; end if;
    if tg_op='UPDATE' and new.organization_id=old.organization_id and v_row->>'leader_id'=v_old->>'leader_id'
      then return new; end if;
  end if;
  perform private.fence_restricted_owner_work(new.organization_id,v_owner);
  select status into v_status from public.organization_memberships where organization_id=new.organization_id and user_id=v_owner
    and (v_target is null or id=v_target) for share nowait;
  if v_status='deactivated' then perform private.fail('A deactivated workspace member cannot receive leadership responsibility.'); end if;
  return new;
end;
$$;
revoke all on function private.guard_restricted_departure_leadership() from public,anon,authenticated,service_role;
create trigger zzz_guard_restricted_departure_leadership before insert or update of leader_id,organization_id
  on public.teams for each row execute function private.guard_restricted_departure_leadership();
create trigger zzz_guard_restricted_departure_leadership before insert or update of head_membership_id,organization_id,archived_at
  on public.departments for each row execute function private.guard_restricted_departure_leadership();
