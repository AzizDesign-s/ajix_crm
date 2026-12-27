-- Existing deletion stays a soft-delete. Restoring changes only that flag.
create index workspace_deleted_contacts_idx on public.contacts(organization_id,deleted_at desc,id desc) where deleted_at is not null;
create index workspace_deleted_companies_idx on public.companies(organization_id,deleted_at desc,id desc) where deleted_at is not null;

create function private.directory_restore_block(p_org uuid,p_owner uuid,p_company uuid,p_source uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=p_owner and m.status='active' and m.license_key='full') then 'owner'
    when p_company is not null and not exists(select 1 from public.companies c where c.organization_id=p_org
      and c.id=p_company and c.deleted_at is null) then 'parent'
    -- A deleted source lead remains historic provenance. Missing/foreign provenance is not accepted.
    when p_source is not null and not exists(select 1 from public.leads l where l.organization_id=p_org and l.id=p_source) then 'source'
    else null
  end;
$$;
revoke all on function private.directory_restore_block(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_deleted_directory(p_org uuid,p_entity text,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; visible_name boolean;
begin
  if p_entity is null or p_entity not in ('contacts','companies') then
    raise exception 'Invalid directory' using errcode='22023'; end if;
  if not coalesce(private.crm_allowed(p_org,p_entity,p_entity||'.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  visible_name:=case when p_entity='contacts'
    then private.workspace_field_visible(p_org,'contact','full_name')
     and private.workspace_field_visible(p_org,'contact','first_name')
     and private.workspace_field_visible(p_org,'contact','last_name')
    else private.workspace_field_visible(p_org,'company','name') end;
  with visible as (
    select t.id,t.deleted_at,t.full_name as name,t.owner_id,t.company_id,t.source_lead_id
    from public.contacts t where p_entity='contacts' and t.organization_id=p_org and t.deleted_at is not null
      and private.crm_can(p_org,'contacts','contacts.read',t.owner_id,false)
    union all
    select t.id,t.deleted_at,t.name,t.owner_id,null::uuid,null::uuid
    from public.companies t where p_entity='companies' and t.organization_id=p_org and t.deleted_at is not null
      and private.crm_can(p_org,'companies','companies.read',t.owner_id,false)
  ), page as (
    select v.id,v.deleted_at,case when visible_name then v.name end as name,
      case when private.crm_can(p_org,p_entity,p_entity||'.update',v.owner_id,true)
        then private.directory_restore_block(p_org,v.owner_id,v.company_id,v.source_lead_id) else 'access' end as blocked
    from visible v order by v.deleted_at desc,v.id desc
    offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25)))
  )
  select jsonb_build_object('total',(select count(*) from visible),'rows',coalesce(
    (select jsonb_agg(to_jsonb(p) order by p.deleted_at desc,p.id desc) from page p),'[]'::jsonb)) into result;
  return result;
end;
$$;
revoke all on function public.workspace_deleted_directory(uuid,text,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_deleted_directory(uuid,text,int,int) to authenticated;

create function private.guard_directory_restore()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.deleted_at is not null and new.deleted_at is null and (
    current_user='authenticated' or not private.workflow_allowed('directory_restore')
  ) then perform private.forbid('Restore deleted directory records through the workspace workflow.'); end if;
  return new;
end;
$$;
create trigger workspace_contact_restore before update of deleted_at on public.contacts for each row execute function private.guard_directory_restore();
create trigger workspace_company_restore before update of deleted_at on public.companies for each row execute function private.guard_directory_restore();
revoke all on function private.guard_directory_restore() from public,anon,authenticated,service_role;

-- The standard CRM has only application soft-delete for these two directories.
revoke delete on public.contacts, public.companies from public,anon,authenticated;

create function public.workspace_restore_directory_record(p_org uuid,p_entity text,p_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare owner_id uuid; company_id uuid; source_lead_id uuid; removed_at timestamptz;
begin
  if p_entity is null or p_entity not in ('contacts','companies') then
    raise exception 'Invalid directory' using errcode='22023'; end if;
  if not coalesce(private.crm_allowed(p_org,p_entity,p_entity||'.update',true),false) then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
    and m.status='active' and m.license_key='full' for share;
  if not found then perform private.forbid(); end if;
  if p_entity='contacts' then
    select t.owner_id,t.company_id,t.source_lead_id,t.deleted_at into owner_id,company_id,source_lead_id,removed_at
    from public.contacts t where t.organization_id=p_org and t.id=p_id and t.deleted_at is not null for update;
  else
    select t.owner_id,t.deleted_at into owner_id,removed_at
    from public.companies t where t.organization_id=p_org and t.id=p_id and t.deleted_at is not null for update;
  end if;
  if not found or not private.crm_can(p_org,p_entity,p_entity||'.read',owner_id,false)
    or not private.crm_can(p_org,p_entity,p_entity||'.update',owner_id,true) then return false; end if;

  perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=owner_id
    and m.status='active' and m.license_key='full' for share;
  if not found then return false; end if;
  if company_id is not null then
    perform 1 from public.companies c where c.organization_id=p_org and c.id=company_id and c.deleted_at is null for share;
    if not found then return false; end if;
  end if;
  if source_lead_id is not null then
    perform 1 from public.leads l where l.organization_id=p_org and l.id=source_lead_id for key share;
    if not found then return false; end if;
  end if;
  perform private.allow_workflow('directory_restore');
  if p_entity='contacts' then
    update public.contacts set deleted_at=null where organization_id=p_org and id=p_id;
  else
    update public.companies set deleted_at=null where organization_id=p_org and id=p_id;
  end if;
  perform private.end_workflow('directory_restore');
  perform private.log_audit('organization',p_org,case when p_entity='contacts' then 'contact.restored' else 'company.restored' end,
    p_entity,p_id,null,jsonb_build_object('previous_deleted_at',removed_at));
  return true;
end;
$$;
revoke all on function public.workspace_restore_directory_record(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_restore_directory_record(uuid,text,uuid) to authenticated;

