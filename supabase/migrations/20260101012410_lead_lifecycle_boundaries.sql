-- Preserve existing lead archive/recycle/conversion and history; enforce its lifecycle at the data boundary.
create policy leads_archive_write_boundary on public.leads as restrictive for update to authenticated
 using (archived_at is null) with check (archived_at is null);
create policy leads_archive_delete_boundary on public.leads as restrictive for delete to authenticated
 using (archived_at is null);

create function private.lead_archive_access(p_org uuid,p_write boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(private.crm_allowed(p_org,'leads',case when p_write then 'leads.update' else 'leads.read' end,p_write),false)
 and coalesce((select r.is_superuser or not exists(select 1 from public.field_permissions f
 where f.organization_id=m.organization_id and f.role_id=m.role_id and f.entity='lead'
 and f.field in ('archive','archived_at','id','updated_at') and (f.access='hidden' or (p_write and f.field in ('archive','archived_at') and f.access='read')))
 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'),false);
$$;
revoke all on function private.lead_archive_access(uuid,boolean) from public,anon,authenticated,service_role;
create function private.guard_lead_lifecycle_state() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
   if new.archived_at is not null or new.converted_at is not null then perform private.forbid('Use the lead lifecycle workflow.'); end if;
   return new;
 end if;
 if new.archived_at is distinct from old.archived_at then
   if current_user in ('authenticated','anon','service_role')
     or not (private.workflow_allowed('lead_restore') or private.workflow_allowed('lead_duplicate_archive') or private.workflow_allowed('lead_duplicate_merge'))
     or old.deleted_at is not null or old.converted_at is not null
     or exists(select 1 from public.lead_conversions x where x.organization_id=old.organization_id and x.lead_id=old.id)
     or (new.deleted_at is not null and not private.workflow_allowed('lead_duplicate_merge'))
   then perform private.forbid('Use the lead lifecycle workflow.'); end if;
   new.updated_at:=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond');
 end if;
 if new.converted_at is distinct from old.converted_at then
   if current_user in ('authenticated','anon','service_role') or not private.workflow_allowed('lead_conversion')
     or old.converted_at is not null or new.converted_at is null or old.archived_at is not null or new.deleted_at is not null
     or not exists(select 1 from public.lead_conversions x where x.organization_id=new.organization_id and x.lead_id=new.id)
     or not exists(select 1 from public.lead_statuses s where s.organization_id=new.organization_id and s.id=new.status_id and s.category='converted')
   then perform private.forbid('Use the lead conversion workflow.'); end if;
 end if;
 return new;
end; $$;
create trigger zz_lead_lifecycle_state before insert or update of archived_at,converted_at on public.leads
for each row execute function private.guard_lead_lifecycle_state();
revoke all on function private.guard_lead_lifecycle_state() from public,anon,authenticated,service_role;

create or replace function private.lead_restore_block(p_org uuid,p_id uuid,p_owner uuid,p_status uuid,p_converted timestamptz)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when p_converted is not null or exists(select 1 from public.lead_conversions c where c.organization_id=p_org and c.lead_id=p_id) then 'converted'
    when exists(select 1 from public.duplicate_candidates d where d.organization_id=p_org and d.record_type='lead'
      and d.record_id=p_id and d.status in ('archived','merged')) then 'duplicate'
    when p_owner is not null and not exists(select 1 from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=p_owner and m.status='active' and m.license_key='full') then 'owner'
    when not exists(select 1 from public.lead_statuses s where s.organization_id=p_org and s.id=p_status
      and s.is_active and s.category <> 'converted') then 'status'
    else null
  end;
$$;
create or replace function public.workspace_archived_leads(p_org uuid,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
  name_allowed boolean;
begin
  if not private.lead_archive_access(p_org,false)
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
      case when private.lead_archive_access(p_org,true) and private.crm_can(p_org,'leads','leads.update',owner_id,true)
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
create or replace function public.workspace_set_lead_archive(p_org uuid,p_ids uuid[],p_operation text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare item record; changed integer := 0;
begin
  if p_operation is null or p_operation not in ('archive','restore') or coalesce(cardinality(p_ids),0) not between 1 and 500 then
    raise exception 'Invalid lead archive request' using errcode='22023';
  end if;
  if not private.lead_archive_access(p_org,false) or not private.lead_archive_access(p_org,true)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
  then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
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
    if item.converted_at is not null or exists(select 1 from public.lead_conversions c where c.organization_id=p_org and c.lead_id=item.id) then continue; end if;
    if p_operation='restore' then
      if item.owner_id is not null then
        perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=item.owner_id and m.status='active' and m.license_key='full' for share;
        if not found then continue; end if;
      end if;
      perform 1 from public.lead_statuses s where s.organization_id=p_org and s.id=item.status_id and s.is_active and s.category<>'converted' for share;
      if not found then continue; end if;
    end if;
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
create or replace function public.workspace_merge_duplicate_lead(p_org uuid,p_candidate uuid,p_revision jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare c public.duplicate_candidates%rowtype; src public.leads%rowtype; plan jsonb;
begin
 select * into c from public.duplicate_candidates x where x.id=p_candidate and x.organization_id=p_org
   and x.record_type='lead' and x.match_type='lead' and x.status='pending'
   and private.lead_duplicate_visible(p_org,x.record_id,x.match_id,x.match_type) for update;
 if not found then return false; end if;
 -- Lock both rows in ID order, including the outgoing record before checking linked business data.
 perform 1 from public.leads l where l.organization_id=p_org and l.id in (c.record_id,c.match_id) order by l.id for update;
 plan:=private.plan_lead_merge(p_org,p_candidate);
 if plan->>'blocked' is not null or p_revision is null or p_revision is distinct from plan->'revision' then return false; end if;
 select * into src from public.leads l where l.organization_id=p_org and l.id=c.record_id;
 if not private.lead_archive_access(p_org,true) then perform private.forbid(); end if;
 perform private.allow_workflow('lead_duplicate_merge');
 -- Keep the complete original and all audit history. No physical delete or reassignment.
 update public.leads set deleted_at=statement_timestamp(),archived_at=statement_timestamp()
  where organization_id=p_org and id=c.record_id;
 perform private.end_workflow('lead_duplicate_merge');
 update public.leads l set
    email=coalesce(l.email, src.email),
    phone=coalesce(l.phone, src.phone),
    whatsapp=coalesce(l.whatsapp, src.whatsapp),
    company_name=coalesce(l.company_name, src.company_name),
    job_title=coalesce(l.job_title, src.job_title),
    website=coalesce(l.website, src.website),
    estimated_value=coalesce(l.estimated_value, src.estimated_value)
 where l.organization_id=p_org and l.id=c.match_id and jsonb_array_length(plan->'fields')>0;
 update public.duplicate_candidates x set status='merged',reviewed_at=statement_timestamp(),reviewed_by=auth.uid()
  where x.organization_id=p_org and x.id=p_candidate;
 perform private.log_audit('organization',p_org,'duplicate.merge_into_match','leads',c.record_id,null,
   jsonb_build_object('match_id',c.match_id,'candidate_id',c.id,'fields',plan->'fields'));
 return true;
end;
$$;
create or replace function public.resolve_duplicate(p_candidate_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare c public.duplicate_candidates%rowtype; result jsonb;
begin
 if p_action is null or p_action not in ('not_duplicate','archive_record') then perform private.forbid(); end if;
 if not exists(select 1 from public.duplicate_candidates c where c.id=p_candidate_id and c.record_type='lead' and c.status='pending'
   and private.lead_duplicate_visible(c.organization_id,c.record_id,c.match_id,c.match_type))
 then perform private.forbid(); end if;
 if p_action='archive_record' then
   select * into c from public.duplicate_candidates x where x.id=p_candidate_id and x.status='pending' for update;
   if not found or not private.lead_archive_access(c.organization_id,true) then perform private.forbid(); end if;
   perform 1 from public.leads l where l.organization_id=c.organization_id and l.id=c.record_id
     and l.deleted_at is null and l.archived_at is null and l.converted_at is null
     and private.crm_can(c.organization_id,'leads','leads.read',l.owner_id,false)
     and private.crm_can(c.organization_id,'leads','leads.update',l.owner_id,true) for update;
   if not found then perform private.forbid(); end if;
   perform private.allow_workflow('lead_duplicate_archive');
   result:=private.resolve_duplicate(p_candidate_id,p_action);
   perform private.end_workflow('lead_duplicate_archive');
   return result;
 end if;
 return private.resolve_duplicate(p_candidate_id,p_action);
end;
$$;
create or replace function public.workspace_safe_field_update(p_org uuid,p_entity text,p_record uuid,p_patch jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if p_entity='lead' then
    perform 1 from public.leads l where l.organization_id=p_org and l.id=p_record
      and l.deleted_at is null and l.archived_at is null
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      and private.crm_can(p_org,'leads','leads.update',l.owner_id,true) for update;
    if not found then perform private.forbid(); end if;
  elsif p_entity='contact' then
    perform 1 from public.contacts c where c.organization_id=p_org and c.id=p_record
      and c.deleted_at is null and c.archived_at is null
      and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
      and private.crm_can(p_org,'contacts','contacts.update',c.owner_id,true) for update;
    if not found then perform private.forbid(); end if;
  elsif p_entity='company' then
    perform 1 from public.companies c where c.organization_id=p_org and c.id=p_record
      and c.deleted_at is null and c.archived_at is null
      and private.crm_can(p_org,'companies','companies.read',c.owner_id,false)
      and private.crm_can(p_org,'companies','companies.update',c.owner_id,true) for update;
    if not found then perform private.forbid(); end if;
  end if;
  return private.workspace_safe_field_update(p_org,p_entity,p_record,p_patch);
end; $$;
create or replace function private.crm_parent_access(p_org uuid,p_entity text,p_id uuid,p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_org uuid; v_owner uuid; v_module text;
begin
 case p_entity
  when 'lead' then v_module:='leads'; select organization_id,owner_id into v_org,v_owner from public.leads where id=p_id and deleted_at is null and (not p_write or archived_at is null);
  when 'contact' then v_module:='contacts'; select organization_id,owner_id into v_org,v_owner from public.contacts where id=p_id and deleted_at is null and (not p_write or archived_at is null);
  when 'company' then v_module:='companies'; select organization_id,owner_id into v_org,v_owner from public.companies where id=p_id and deleted_at is null and (not p_write or archived_at is null);
  when 'deal' then v_module:='deals'; select organization_id,owner_id into v_org,v_owner from public.deals where id=p_id and deleted_at is null;
  when 'quotation' then v_module:='quotations'; select organization_id,owner_id into v_org,v_owner from public.quotations where id=p_id and deleted_at is null;
  when 'product' then v_module:='products'; select organization_id,owner_id into v_org,v_owner from public.products where id=p_id and deleted_at is null;
  else return false;
 end case;
 if v_org is null or (p_org is not null and p_org is distinct from v_org) then return false; end if;
 if p_entity='quotation' and not private.quotation_raw_visible(v_org) then return false; end if;
 if p_write then return private.crm_can(v_org,v_module,v_module||'.read',v_owner,false) and private.crm_can(v_org,v_module,v_module||'.update',v_owner,true); end if;
 return private.crm_can(v_org,v_module,v_module||'.read',v_owner,false)
  or (p_entity='quotation' and private.crm_can(v_org,v_module,'quotations.approve',v_owner,false))
  or private.has_support_access(v_org,v_module);
end; $$;
create or replace function public.global_search(p_org uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid;
  v_super boolean;
  v_pattern text;
  v_lead jsonb;
  v_contact jsonb;
  v_company jsonb;
  v_deal jsonb;
  v_quote jsonb;
  v_product jsonb;
  v_task jsonb;
  v_role_rank int;
  v_team_search boolean;
  v_result jsonb;
begin
  if p_query is null or char_length(btrim(p_query)) < 2 then return null; end if;
  if private.org_access_level(p_org) not in ('read','write') then perform private.forbid(); end if;
  select r.id,r.is_superuser,r.rank into v_role,v_super,v_role_rank from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  v_pattern := '%' || replace(replace(replace(left(btrim(p_query),80),'\','\\'),'%','\%'),'_','\_') || '%';
  v_lead := private.workspace_remove_hidden_projection(p_org,v_role,'lead',v_super,'{"full_name":true,"company_name":true,"email":true,"phone":true}');
  v_contact := private.workspace_remove_hidden_projection(p_org,v_role,'contact',v_super,'{"full_name":true,"email":true,"phone":true}');
  v_company := private.workspace_remove_hidden_projection(p_org,v_role,'company',v_super,'{"name":true,"industry":true}');
  v_deal := private.workspace_remove_hidden_projection(p_org,v_role,'deal',v_super,'{"name":true,"status":true}');
  v_quote := private.workspace_remove_hidden_projection(p_org,v_role,'quotation',v_super,'{"quote_number":true,"title":true}');
  v_product := private.workspace_remove_hidden_projection(p_org,v_role,'product',v_super,'{"name":true,"sku":true}');
  v_task := private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,'{"subject":true,"type":true,"status":true}');
  v_team_search := coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'team','team.read',false)
    and private.crm_allowed(p_org,'team','team.manage',true)
    and exists(select 1 from public.organizations o where o.id=p_org and o.status='active');
  select jsonb_build_object(
    'leads',coalesce((select jsonb_agg(x) from (
      select l.id,l.full_name as label,coalesce(case when v_lead?'company_name' then l.company_name end,case when v_lead?'email' then l.email::text end,case when v_lead?'phone' then l.phone end) as sublabel
      from public.leads l where l.organization_id=p_org and l.deleted_at is null and l.archived_at is null and l.converted_at is null and v_lead?'full_name'
      and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      and (l.full_name ilike v_pattern or (v_lead?'email' and l.email::text ilike v_pattern) or (v_lead?'phone' and l.phone ilike v_pattern) or (v_lead?'company_name' and l.company_name ilike v_pattern))
      order by l.updated_at desc,l.id limit 5) x),'[]'::jsonb),
    'contacts',coalesce((select jsonb_agg(x) from (
      select c.id,c.full_name as label,coalesce(case when v_contact?'email' then c.email::text end,case when v_contact?'phone' then c.phone end) as sublabel
      from public.contacts c where c.organization_id=p_org and c.deleted_at is null and c.archived_at is null and v_contact?'full_name'
      and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
      and (c.full_name ilike v_pattern or (v_contact?'email' and c.email::text ilike v_pattern) or (v_contact?'phone' and c.phone ilike v_pattern))
      order by c.updated_at desc,c.id limit 5) x),'[]'::jsonb),
    'companies',coalesce((select jsonb_agg(x) from (
      select c.id,c.name as label,case when v_company?'industry' then c.industry end as sublabel
      from public.companies c where c.organization_id=p_org and c.deleted_at is null and c.archived_at is null and v_company?'name'
      and private.crm_can(p_org,'companies','companies.read',c.owner_id,false) and c.name ilike v_pattern
      order by c.updated_at desc,c.id limit 5) x),'[]'::jsonb),
    'deals',coalesce((select jsonb_agg(x) from (
      select d.id,d.name as label,case when v_deal?'status' then d.status end as sublabel
      from public.deals d where d.organization_id=p_org and d.deleted_at is null and v_deal?'name'
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false) and d.name ilike v_pattern
      order by d.updated_at desc,d.id limit 5) x),'[]'::jsonb),
    'quotations',coalesce((select jsonb_agg(x) from (
      select qq.id,qq.quote_number as label,case when v_quote?'title' then qq.title end as sublabel
      from public.quotations qq where qq.organization_id=p_org and qq.deleted_at is null and v_quote?'quote_number'
      and (private.crm_can(p_org,'quotations','quotations.read',qq.owner_id,false) or private.crm_can(p_org,'quotations','quotations.approve',qq.owner_id,false))
      and (qq.quote_number ilike v_pattern or (v_quote?'title' and qq.title ilike v_pattern))
      order by qq.updated_at desc,qq.id limit 5) x),'[]'::jsonb),
    'products',coalesce((select jsonb_agg(x) from (
      select p.id,p.name as label,case when v_product?'sku' then p.sku end as sublabel
      from public.products p where p.organization_id=p_org and p.deleted_at is null and v_product?'name'
      and private.crm_can(p_org,'products','products.read',p.owner_id,false)
      and (p.name ilike v_pattern or (v_product?'sku' and p.sku ilike v_pattern))
      order by p.updated_at desc,p.id limit 5) x),'[]'::jsonb),
    'tasks',coalesce((select jsonb_agg(x) from (
      select a.id,a.subject as label,case when v_task?'status' then a.status end as sublabel
      from public.activities a where a.organization_id=p_org and a.deleted_at is null and a.type='task'
      and v_task?'subject' and v_task?'type'
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      and a.subject ilike v_pattern
      order by a.updated_at desc,a.id limit 5) x),'[]'::jsonb),
    'employees',coalesce((select jsonb_agg(x) from (
      select m.id,left(p.full_name,200) as label,null::text as sublabel
      from public.organization_memberships m
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      join public.profiles p on p.id=m.user_id
      where v_team_search and m.organization_id=p_org and m.status='active'
        and p.full_name ilike v_pattern and nullif(btrim(p.full_name),'') is not null
        and (m.user_id=(select auth.uid()) or ((v_super or (not r.is_superuser and r.rank<v_role_rank))
          and private.crm_can(p_org,'team','team.manage',m.user_id,true)))
      order by p.full_name,m.id limit 5) x),'[]'::jsonb)
  ) into v_result;
  return v_result;
end; $$;
create or replace function public.workspace_lead_projection_view(
  p_org uuid,p_lead uuid,p_offset int,p_limit int,p_view text
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role uuid;
  v_super boolean;
  v_limit int := case when p_lead is not null then 1 else greatest(1,least(100,coalesce(p_limit,25))) end;
  v_offset int := case when p_lead is not null then 0 else greatest(0,least(20000,coalesce(p_offset,0))) end;
  v_result jsonb;
begin
  if p_view is null or p_view not in ('active','converted','all') then perform private.forbid(); end if;
  if p_lead is null and p_view='converted' and not private.workspace_field_visible(p_org,'lead','converted_at') then perform private.forbid(); end if;
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'leads','leads.read',false)
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  with candidate as materialized (
    select l.id,l.full_name,l.first_name,l.last_name,l.email::text as email,l.phone,l.whatsapp,l.company_name,
      l.job_title,l.website,l.status_id,l.source_id,l.priority,l.score,l.estimated_value,l.currency,
      l.next_follow_up_at,l.converted_at,l.archived_at,l.owner_id,l.created_at,l.updated_at
    from public.leads l
    where l.organization_id=p_org and l.deleted_at is null and (p_lead is null or l.id=p_lead)
      and (p_lead is not null or p_view='all' or (p_view='active' and l.archived_at is null and l.converted_at is null) or (p_view='converted' and l.converted_at is not null))
      and private.crm_can(l.organization_id,'leads','leads.read',l.owner_id,false)
    order by l.id offset v_offset limit (v_limit+1)
  ), page as (
    select c.id,private.workspace_remove_hidden_projection(p_org,v_role,'lead',v_super,to_jsonb(c)) as payload
    from candidate c order by c.id limit v_limit
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(page.payload order by page.id) from page),'[]'::jsonb),
    'hasMore',(select count(*)>v_limit from candidate)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.workspace_lead_projection_view(uuid,uuid,int,int,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_projection_view(uuid,uuid,int,int,text) to authenticated;
create or replace function public.workspace_lead_projection(p_org uuid,p_lead uuid default null,p_offset int default 0,p_limit int default 25)
returns jsonb language sql stable security definer set search_path='' as $$
 select public.workspace_lead_projection_view(p_org,p_lead,p_offset,p_limit,'active');
$$;

-- Preserve existing links, but do not create a new relationship to an archived or deleted lead.
create function private.guard_active_lead_reference() returns trigger
language plpgsql security definer set search_path='' as $$
declare ref uuid; old_ref uuid;
begin
 ref:=(to_jsonb(new)->>tg_argv[0])::uuid;
 if ref is null then return new; end if;
 if tg_op='UPDATE' then
   old_ref:=(to_jsonb(old)->>tg_argv[0])::uuid;
   if new.organization_id is not distinct from old.organization_id and ref is not distinct from old_ref then return new; end if;
 end if;
 perform 1 from public.leads l where l.organization_id=new.organization_id and l.id=ref
   and l.archived_at is null and l.deleted_at is null
   and ((select auth.uid()) is null or private.crm_can(new.organization_id,'leads','leads.read',l.owner_id,false)) for share;
 if not found then perform private.fail('Select an active lead.'); end if;
 return new;
end; $$;
revoke all on function private.guard_active_lead_reference() from public,anon,authenticated,service_role;
create trigger zz_lead_reference before insert or update of organization_id,source_lead_id on public.contacts
for each row execute function private.guard_active_lead_reference('source_lead_id');
do $$
declare t text;
begin
 foreach t in array array['deals','activities','notes','attachments','lead_conversions'] loop
   execute format('create trigger zz_lead_reference before insert or update of organization_id,lead_id on public.%I for each row execute function private.guard_active_lead_reference(''lead_id'')',t);
 end loop;
end; $$;
