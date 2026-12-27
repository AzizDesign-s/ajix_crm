-- Restore archived Leads without reviving deleted, duplicate-resolved or converted data.
create index workspace_lead_archive_idx on public.leads(organization_id, archived_at desc,id desc)
  where archived_at is not null and deleted_at is null;

create function private.lead_restore_block(p_org uuid,p_id uuid,p_owner uuid,p_status uuid,p_converted timestamptz)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when p_converted is not null or exists(select 1 from public.lead_conversions c where c.organization_id=p_org and c.lead_id=p_id) then 'converted'
    when exists(select 1 from public.duplicate_candidates d where d.organization_id=p_org and d.record_type='lead'
      and d.record_id=p_id and d.status in ('archived','merged')) then 'duplicate'
    when p_owner is not null and not exists(select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=p_owner and m.status='active') then 'owner'
    when not exists(select 1 from public.lead_statuses s where s.organization_id=p_org and s.id=p_status
      and s.is_active and s.category <> 'converted') then 'status'
    else null
  end;
$$;
revoke all on function private.lead_restore_block(uuid,uuid,uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

create function public.workspace_archived_leads(p_org uuid,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
  name_allowed boolean;
begin
  if not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  name_allowed := private.workspace_field_visible(p_org,'lead','full_name')
    and private.workspace_field_visible(p_org,'lead','first_name')
    and private.workspace_field_visible(p_org,'lead','last_name');
  with visible as (
    select l.id,l.archived_at,l.full_name,l.owner_id,l.status_id,l.converted_at
    from public.leads l
    where l.organization_id=p_org and l.deleted_at is null and l.archived_at is not null
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
  ), page as (
    select id,archived_at,case when name_allowed then full_name end as name,
      case when private.crm_can(p_org,'leads','leads.update',owner_id,true)
        then private.lead_restore_block(p_org,id,owner_id,status_id,converted_at) else 'access' end as blocked
    from visible
    order by archived_at desc,id desc
    offset greatest(0,least(20000,coalesce(p_offset,0))) limit greatest(1,least(100,coalesce(p_limit,25)))
  )
  select jsonb_build_object('total',(select count(*) from visible),'rows',coalesce(
    (select jsonb_agg(to_jsonb(p) order by p.archived_at desc,p.id desc) from page p),'[]'::jsonb)) into result;
  return result;
end;
$$;
revoke all on function public.workspace_archived_leads(uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_archived_leads(uuid,int,int) to authenticated;

create function private.guard_lead_restoration()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if old.deleted_at is not null and new.deleted_at is null then
    perform private.forbid('Deleted leads cannot be restored.');
  end if;
  if old.archived_at is not null and new.archived_at is null and (current_user='authenticated' or not private.workflow_allowed('lead_restore')) then
    perform private.forbid('Restore archived leads through the workspace workflow.');
  end if;
  return new;
end;
$$;
create trigger workspace_guard_lead_restore before update of archived_at,deleted_at on public.leads
  for each row execute function private.guard_lead_restoration();
revoke all on function private.guard_lead_restoration() from public,anon,authenticated,service_role;

create function public.workspace_set_lead_archive(p_org uuid,p_ids uuid[],p_operation text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare item record; changed integer := 0;
begin
  if p_operation is null or p_operation not in ('archive','restore') or coalesce(cardinality(p_ids),0) not between 1 and 500 then
    raise exception 'Invalid lead archive request' using errcode='22023';
  end if;
  if not coalesce(private.crm_allowed(p_org,'leads','leads.update',true),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  for item in
    select l.id,l.owner_id,l.status_id,l.converted_at,l.archived_at
    from public.leads l where l.organization_id=p_org and l.id=any(p_ids) and l.deleted_at is null
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      and private.crm_can(p_org,'leads','leads.update',l.owner_id,true)
      and (case when p_operation='archive' then l.archived_at is null else l.archived_at is not null end)
    order by l.id for update
  loop
    if p_operation='restore' and private.lead_restore_block(p_org,item.id,item.owner_id,item.status_id,item.converted_at) is not null
      then continue; end if;
    if p_operation='archive' and item.converted_at is not null then continue; end if;
    perform private.allow_workflow('lead_restore');
    update public.leads set archived_at=case when p_operation='archive' then statement_timestamp() else null end
      where organization_id=p_org and id=item.id;
    perform private.end_workflow('lead_restore');
    perform private.log_audit('organization',p_org,case when p_operation='archive' then 'lead.archived' else 'lead.restored' end,
      'leads',item.id,null,jsonb_build_object('previous_archived_at',item.archived_at));
    changed:=changed+1;
  end loop;
  return changed;
end;
$$;
revoke all on function public.workspace_set_lead_archive(uuid,uuid[],text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_set_lead_archive(uuid,uuid[],text) to authenticated;

