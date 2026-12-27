-- Exact offboarding counts and safe quotation ownership transfer; no quote content or history mutation.
create function public.workspace_offboarding_blockers(p_org uuid,p_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_member public.organization_memberships%rowtype; v_owner boolean;
begin
  if (select auth.uid()) is null or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or not private.crm_allowed(p_org,'team','team.manage',true)
    or not exists(select 1 from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full' and r.is_superuser)
    then perform private.forbid(); end if;
  select * into v_member from public.organization_memberships m
    where m.organization_id=p_org and m.id=p_member and m.status='active' and m.user_id<>(select auth.uid());
  if not found then perform private.forbid(); end if;
  select owner_user_id=v_member.user_id into v_owner from public.organizations where id=p_org;
  return jsonb_build_object(
    'owner',coalesce(v_owner,false),
    'quotations',case when private.crm_can(p_org,'quotations','quotations.read',v_member.user_id,false) then
      (select count(*) from public.quotations q where q.organization_id=p_org and q.owner_id=v_member.user_id
        and q.deleted_at is null and q.customer_status not in ('accepted','declined','expired')) end,
    'products',case when private.crm_can(p_org,'products','products.read',v_member.user_id,false) then
      (select count(*) from public.products p where p.organization_id=p_org and p.owner_id=v_member.user_id
        and p.deleted_at is null and p.status='active') end,
    'campaigns',case when private.crm_allowed(p_org,'marketing','marketing.read',false) then
      (select count(*) from public.campaigns c where c.organization_id=p_org and c.owner_id=v_member.user_id and c.status<>'completed') end,
    'webForms',case when private.crm_allowed(p_org,'marketing','integrations.manage',false) then
      (select count(*) from public.web_forms f where f.organization_id=p_org and f.default_owner_id=v_member.user_id and f.is_active) end,
    'metaPages',case when private.crm_allowed(p_org,'marketing','integrations.manage',false) then
      (select count(*) from public.meta_page_connections c where c.organization_id=p_org and c.default_owner_id=v_member.user_id and c.is_active) end);
end;
$$;
revoke all on function public.workspace_offboarding_blockers(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_offboarding_blockers(uuid,uuid) to authenticated;

-- A new owner must be able to see and handle the quote itself. No grant, role,
-- approval actor, current version, locked line item or customer-link changes.
create function private.offboarding_quotation_owner_eligible(p_org uuid,p_role uuid,p_need_send boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select r.is_superuser or (
    exists(select 1 from public.role_permissions rp where rp.organization_id=p_org
      and rp.role_id=r.id and rp.permission_key='quotations.read' and rp.scope is not null)
    and exists(select 1 from public.role_permissions rp where rp.organization_id=p_org
      and rp.role_id=r.id and rp.permission_key='quotations.update' and rp.scope is not null)
    and (not p_need_send or exists(select 1 from public.role_permissions rp where rp.organization_id=p_org
      and rp.role_id=r.id and rp.permission_key='quotations.send' and rp.scope is not null))
    and not exists(select 1 from public.field_permissions f where f.organization_id=p_org
      and f.role_id=r.id and (f.access='hidden' or (f.entity='quotation' and f.access='read'))
      and ((f.entity='deal' and f.field='value') or (f.entity='product' and f.field in ('unit_price','max_discount_percent'))
        or (f.entity='quotation' and f.field in ('title','pricing','total','subtotal','discount_total','tax_total',
          'grand_total','unit_price','discount_percent','max_discount_percent','quantity','currency','line_total',
          'tax_rate','line_subtotal','line_discount','line_tax'))))
  ) from public.organization_roles r where r.id=p_role and r.organization_id=p_org),false);
$$;
revoke all on function private.offboarding_quotation_owner_eligible(uuid,uuid,boolean) from public,anon,authenticated,service_role;


-- Reassign only documented work items, preserving creator/history fields.
create or replace function public.complete_workspace_offboarding(p_org uuid,p_member uuid,p_recipient uuid,p_confirm boolean)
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
    select 1 from public.products where organization_id=p_org and owner_id=v_departing.user_id and deleted_at is null and status='active'
    union all select 1 from public.campaigns where organization_id=p_org and owner_id=v_departing.user_id and status<>'completed'
    union all select 1 from public.web_forms where organization_id=p_org and default_owner_id=v_departing.user_id and is_active
    union all select 1 from public.meta_page_connections where organization_id=p_org and default_owner_id=v_departing.user_id and is_active
  ) then perform private.fail('Resolve active catalog, campaigns or intake ownership before offboarding.'); end if;

  -- Only active commercial quotations with a coherent current version may
  -- move. Preserve every historical approval and immutable financial value.
  if exists (select 1 from public.quotations q where q.organization_id=p_org
      and q.owner_id=v_departing.user_id and q.deleted_at is null
      and q.customer_status not in ('accepted','declined','expired')) then
    if not private.crm_can(p_org,'quotations','quotations.read',v_departing.user_id,false)
      or not private.crm_can(p_org,'quotations','quotations.update',v_departing.user_id,true)
      or not private.crm_can(p_org,'quotations','quotations.update',v_recipient.user_id,true)
      or not private.quotation_pricing_allowed(p_org,true)
      or not private.workspace_quotation_title_allowed(p_org,true)
      then perform private.forbid(); end if;
    -- Follow the membership lock ordering of the existing offboarding RPC.
    -- Lock destination role against edits through the role-save workflow.
    perform 1 from public.organization_roles where organization_id=p_org and id=v_recipient.role_id for share;
    perform 1 from public.quotations q where q.organization_id=p_org
      and q.owner_id=v_departing.user_id and q.deleted_at is null
      and q.customer_status not in ('accepted','declined','expired') order by q.id for update;
    if exists(select 1 from public.quotations q where q.organization_id=p_org
      and q.owner_id=v_departing.user_id and q.deleted_at is null and q.customer_status not in ('accepted','declined','expired')
      and (not private.offboarding_quotation_owner_eligible(p_org,v_recipient.role_id,q.internal_status='approved')
        or not exists(select 1 from public.quotation_versions v where v.organization_id=p_org
          and v.quotation_id=q.id and v.id=q.current_version_id and v.status=q.internal_status)))
      then perform private.fail('Choose a receiving member who can handle every active quotation and resolve incomplete quotation state.'); end if;
    update public.quotations q set owner_id=v_recipient.user_id
      where q.organization_id=p_org and q.owner_id=v_departing.user_id and q.deleted_at is null
        and q.customer_status not in ('accepted','declined','expired');
    get diagnostics v_count=row_count;
  else
    v_count:=0;
  end if;
  v_counts:=v_counts||jsonb_build_object('quotations',v_count);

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


-- Fence not only new ownership, but also reopening terminal historical
-- quotations. A concurrent reopen must not create active orphaned work after
-- offboarding committed. Ending an existing quotation remains permitted.
create function private.guard_offboarded_quotation_assignment()
returns trigger language plpgsql volatile security definer set search_path='' as $$
declare v_status public.membership_status;
begin
  if new.owner_id is null then return new; end if;
  if tg_op='UPDATE' and new.owner_id is not distinct from old.owner_id and new.organization_id=old.organization_id then
    if new.deleted_at is not null or new.customer_status in ('accepted','declined','expired')
      or (old.deleted_at is null and old.customer_status not in ('accepted','declined','expired')) then return new; end if;
  end if;
  select m.status into v_status from public.organization_memberships m
    where m.organization_id=new.organization_id and m.user_id=new.owner_id for share;
  if v_status='deactivated' then perform private.fail('A deactivated workspace member cannot own new assignments.'); end if;
  return new;
end;
$$;
revoke all on function private.guard_offboarded_quotation_assignment() from public,anon,authenticated,service_role;
create trigger zz_guard_offboarded_assignment before insert or update of owner_id,organization_id,customer_status,deleted_at
on public.quotations for each row execute function private.guard_offboarded_quotation_assignment();

