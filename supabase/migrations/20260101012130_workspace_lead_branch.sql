-- Optional Lead organizational branch association; never authorizes access or transfers ownership.
create table private.workspace_lead_branches (
  organization_id uuid not null,
  lead_id uuid not null,
  branch_id uuid,
  revision integer not null default 1 check(revision>0),
  primary key(organization_id,lead_id),
  foreign key(organization_id,lead_id) references public.leads(organization_id,id) on delete cascade,
  foreign key(organization_id,branch_id) references public.workspace_branches(organization_id,id) deferrable initially deferred
);
alter table private.workspace_lead_branches enable row level security;
revoke all on private.workspace_lead_branches from public,anon,authenticated,service_role;

create function private.workspace_lead_branch_field_allowed(p_org uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select r.is_superuser or not exists(select 1 from public.field_permissions f
      where f.organization_id=m.organization_id and f.role_id=m.role_id and f.entity='lead'
        and (f.field in ('branch_id','branch','branch_name') or (not p_write and f.field='id'))
        and (f.access='hidden' or (p_write and f.access='read')))
    from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
  ),false);
$$;
revoke all on function private.workspace_lead_branch_field_allowed(uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_lead_branch(p_org uuid,p_lead uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_owner uuid; v_converted timestamptz; v_archived timestamptz;
  v_revision integer; v_current jsonb; v_choices jsonb; v_edit boolean; v_more boolean:=false;
begin
  if not private.crm_allowed(p_org,'team','team.read',false) or not private.workspace_lead_branch_field_allowed(p_org,false)
    then return null; end if;
  select owner_id,converted_at,archived_at into v_owner,v_converted,v_archived
    from public.leads where organization_id=p_org and id=p_lead and deleted_at is null;
  if not found or not private.crm_can(p_org,'leads','leads.read',v_owner,false) then return null; end if;
  v_edit:=v_converted is null and v_archived is null and private.crm_can(p_org,'leads','leads.update',v_owner,true)
    and private.workspace_lead_branch_field_allowed(p_org,true);
  select l.revision,case when b.id is not null then jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'archived',b.archived_at is not null) end
    into v_revision,v_current from private.workspace_lead_branches l
    left join public.workspace_branches b on b.organization_id=l.organization_id and b.id=l.branch_id
    where l.organization_id=p_org and l.lead_id=p_lead;
  if v_edit then
    with choices as materialized (
      select b.id,b.name,b.code from public.workspace_branches b where b.organization_id=p_org and b.archived_at is null
      order by b.name,b.id limit 101
    )
    select coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'code',c.code) order by c.name,c.id)
      from (select * from choices order by name,id limit 100) c),'[]'::jsonb),(select count(*)>100 from choices)
    into v_choices,v_more;
  end if;
  return jsonb_build_object('current',v_current,'choices',coalesce(v_choices,'[]'::jsonb),'canEdit',v_edit,
    'revision',coalesce(v_revision,0),'hasMore',v_more);
end; $$;
revoke all on function public.workspace_lead_branch(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_branch(uuid,uuid) to authenticated;

create function public.set_workspace_lead_branch(p_org uuid,p_lead uuid,p_expected integer,p_branch uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_owner uuid; v_converted timestamptz; v_archived timestamptz; v_revision integer; v_current uuid;
begin
  if p_expected is null or p_expected<0 or not private.crm_allowed(p_org,'team','team.read',false)
    or not private.workspace_lead_branch_field_allowed(p_org,false) or not private.workspace_lead_branch_field_allowed(p_org,true)
    then perform private.forbid(); end if;
  select owner_id,converted_at,archived_at into v_owner,v_converted,v_archived from public.leads
    where organization_id=p_org and id=p_lead and deleted_at is null for update;
  if not found or v_converted is not null or v_archived is not null
    or not private.crm_can(p_org,'leads','leads.read',v_owner,false)
    or not private.crm_can(p_org,'leads','leads.update',v_owner,true)
    or not private.workspace_lead_branch_field_allowed(p_org,false) or not private.workspace_lead_branch_field_allowed(p_org,true)
    then perform private.forbid(); end if;
  select revision,branch_id into v_revision,v_current from private.workspace_lead_branches
    where organization_id=p_org and lead_id=p_lead;
  if p_expected<>coalesce(v_revision,0) then return 'conflict'; end if;
  if p_branch is not null then
    perform 1 from public.workspace_branches b where b.organization_id=p_org and b.id=p_branch and b.archived_at is null for share;
    if not found then return 'unavailable'; end if;
  end if;
  if p_branch is not distinct from v_current then return 'unchanged'; end if;
  insert into private.workspace_lead_branches as previous(organization_id,lead_id,branch_id,revision)
    values(p_org,p_lead,p_branch,1)
    on conflict(organization_id,lead_id) do update set branch_id=excluded.branch_id,revision=previous.revision+1;
  perform private.log_audit('organization',p_org,'lead.branch_changed','leads',p_lead,null,
    jsonb_build_object('previous_branch_id',v_current,'branch_id',p_branch));
  return 'saved';
end; $$;
revoke all on function public.set_workspace_lead_branch(uuid,uuid,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.set_workspace_lead_branch(uuid,uuid,integer,uuid) to authenticated;

