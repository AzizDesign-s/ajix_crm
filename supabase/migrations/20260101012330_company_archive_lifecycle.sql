-- Companies only: reversible archive independent of deletion, no contact/employee deactivation.
alter table public.companies add column archived_at timestamptz;
create index companies_archived_directory_idx on public.companies(organization_id,archived_at desc,id desc)
  where archived_at is not null and deleted_at is null;
alter policy companies_update on public.companies
  using (archived_at is null and private.crm_can(organization_id,'companies','companies.update',owner_id,true))
  with check (archived_at is null and private.crm_can(organization_id,'companies','companies.update',owner_id,true));
alter policy companies_delete on public.companies
  using (archived_at is null and private.crm_can(organization_id,'companies','companies.delete',owner_id,true));
revoke update(archived_at) on public.companies from public,anon,authenticated;

create function private.guard_company_archive_state() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.archived_at is not null then perform private.forbid(); end if;
  elsif new.archived_at is distinct from old.archived_at then
    if current_user in ('authenticated','anon','service_role') or not private.workflow_allowed('company_archive')
       or old.deleted_at is not null or new.deleted_at is not null then perform private.forbid(); end if;
    new.updated_at:=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond');
  end if;
  return new;
end; $$;
create trigger zz_company_archive_state before insert or update of archived_at on public.companies
for each row execute function private.guard_company_archive_state();
revoke all on function private.guard_company_archive_state() from public,anon,authenticated,service_role;

create function private.company_archive_access(p_org uuid,p_write boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(private.crm_allowed(p_org,'companies',case when p_write then 'companies.update' else 'companies.read' end,p_write),false)
    and coalesce((
      select r.is_superuser or not exists(select 1 from public.field_permissions f where f.organization_id=m.organization_id
        and f.role_id=m.role_id and f.entity='company' and f.field in ('archive','archived_at','id','updated_at')
        and (f.access='hidden' or (p_write and f.field in ('archive','archived_at') and f.access='read')))
      from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'),false);
$$;
revoke all on function private.company_archive_access(uuid,boolean) from public,anon,authenticated,service_role;

create function private.company_archive_restore_block(p_org uuid,p_id uuid,p_owner uuid) returns text
language sql stable security definer set search_path='' as $$
  select coalesce(private.directory_restore_block(p_org,p_owner,null,null),
    case when exists(select 1 from public.companies original join public.companies other
      on other.organization_id=original.organization_id and other.id<>original.id
      where original.organization_id=p_org and original.id=p_id and other.deleted_at is null and other.archived_at is null
      and private.crm_can(p_org,'companies','companies.read',other.owner_id,false)
      and ((private.workspace_field_visible(p_org,'company','name') and nullif(lower(btrim(original.name)),'')=lower(btrim(other.name)))
        or (private.workspace_field_visible(p_org,'company','email') and nullif(private.normalize_email(original.email::text),'')=private.normalize_email(other.email::text))))
      then 'duplicate' end);
$$;
revoke all on function private.company_archive_restore_block(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_company_archive_state(p_org uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.companies%rowtype; can_update boolean;
begin
  if not private.company_archive_access(p_org,false) then return null; end if;
  select * into c from public.companies where organization_id=p_org and id=p_id and deleted_at is null;
  if not found or not private.crm_can(p_org,'companies','companies.read',c.owner_id,false) then return null; end if;
  can_update:=private.company_archive_access(p_org,true) and private.crm_can(p_org,'companies','companies.update',c.owner_id,true);
  return jsonb_build_object('archived_at',c.archived_at,'revision',c.updated_at,'can_change',can_update,
    'blocked',case when c.archived_at is not null and can_update then private.company_archive_restore_block(p_org,c.id,c.owner_id) end);
end; $$;
revoke all on function public.workspace_company_archive_state(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_company_archive_state(uuid,uuid) to authenticated;

create function public.workspace_archived_companies(p_org uuid,p_offset int default 0,p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; visible_name boolean;
begin
  if not private.company_archive_access(p_org,false) then return null; end if;
  visible_name:=private.workspace_field_visible(p_org,'company','name');
  with scoped as (
    select c.id,c.name,c.archived_at,c.updated_at,c.owner_id
    from public.companies c where c.organization_id=p_org and c.archived_at is not null and c.deleted_at is null
      and private.crm_can(p_org,'companies','companies.read',c.owner_id,false)
  ), page as (
    select id,archived_at,updated_at revision,case when visible_name then name end name,
      case when private.company_archive_access(p_org,true) and private.crm_can(p_org,'companies','companies.update',owner_id,true)
        then private.company_archive_restore_block(p_org,id,owner_id) else 'access' end blocked
    from scoped order by archived_at desc,id desc offset greatest(0,least(coalesce(p_offset,0),20000))
    limit greatest(1,least(coalesce(p_limit,25),100))
  )
  select jsonb_build_object('total',(select count(*) from scoped),'rows',coalesce(
    (select jsonb_agg(to_jsonb(p) order by p.archived_at desc,p.id desc) from page p),'[]'::jsonb)) into result;
  return result;
end; $$;
revoke all on function public.workspace_archived_companies(uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_archived_companies(uuid,int,int) to authenticated;

create function public.set_workspace_company_archive(p_org uuid,p_id uuid,p_expected timestamptz,p_archive boolean)
returns text language plpgsql security definer set search_path='' as $$
declare c public.companies%rowtype;
begin
  if p_expected is null or p_archive is null or not private.company_archive_access(p_org,false)
    or not private.company_archive_access(p_org,true) then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full' for share of m,r;
  if not found then perform private.forbid(); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('company-archive:'||p_org::text,0));
  select * into c from public.companies where organization_id=p_org and id=p_id and deleted_at is null for update;
  if not found or not private.crm_can(p_org,'companies','companies.read',c.owner_id,false)
    or not private.crm_can(p_org,'companies','companies.update',c.owner_id,true)
    or not private.company_archive_access(p_org,false) or not private.company_archive_access(p_org,true)
    then perform private.forbid(); end if;
  if c.updated_at is distinct from p_expected then return 'conflict'; end if;
  if (c.archived_at is not null)=p_archive then return 'unchanged'; end if;
  if not p_archive then
    if private.company_archive_restore_block(p_org,c.id,c.owner_id) is not null then return 'blocked'; end if;
    perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=c.owner_id
      and m.status='active' and m.license_key='full' for share;
    if not found then return 'blocked'; end if;
  end if;
  perform private.allow_workflow('company_archive');
  update public.companies set archived_at=case when p_archive then statement_timestamp() else null end
    where organization_id=p_org and id=p_id;
  perform private.end_workflow('company_archive');
  perform private.log_audit('organization',p_org,case when p_archive then 'company.archived' else 'company.unarchived' end,
    'company',p_id,null,null);
  return 'saved';
end; $$;
revoke all on function public.set_workspace_company_archive(uuid,uuid,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_workspace_company_archive(uuid,uuid,timestamptz,boolean) to authenticated;

-- Existing employer/company references are historical; only new or changed links require an active scoped company.
create function private.guard_active_company_reference() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.company_id is null then return new; end if;
  if tg_op='UPDATE' then
    if new.organization_id is not distinct from old.organization_id and new.company_id is not distinct from old.company_id then return new; end if;
  end if;
  perform 1 from public.companies c where c.organization_id=new.organization_id and c.id=new.company_id
    and c.archived_at is null and c.deleted_at is null
    and ((select auth.uid()) is null or private.workflow_allowed('lead_conversion') or private.crm_can(new.organization_id,'companies','companies.read',c.owner_id,false)) for share;
  if not found then perform private.fail('Select an active company.'); end if;
  return new;
end; $$;
revoke all on function private.guard_active_company_reference() from public,anon,authenticated,service_role;
do $$
declare t text;
begin
  foreach t in array array['contacts','deals','quotations','activities','notes','attachments','lead_conversions'] loop
    execute format('create trigger zz_company_active_reference before insert or update of organization_id,company_id on public.%I for each row execute function private.guard_active_company_reference()',t);
  end loop;
end; $$;
create or replace function public.workspace_safe_field_update(p_org uuid,p_entity text,p_record uuid,p_patch jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if p_entity='contact' then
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

create or replace function public.workspace_directory_projection(
  p_org uuid,p_entity text,p_record uuid default null,p_offset int default 0,p_limit int default 25
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role uuid; v_super boolean; v_field_entity text; v_result jsonb;
  v_limit int := case when p_record is not null then 1 else greatest(1,least(100,coalesce(p_limit,25))) end;
  v_offset int := case when p_record is not null then 0 else greatest(0,least(20000,coalesce(p_offset,0))) end;
begin
  v_field_entity := case p_entity when 'contacts' then 'contact' when 'companies' then 'company'
    when 'deals' then 'deal' when 'products' then 'product' end;
  if v_field_entity is null or (select auth.uid()) is null or not private.crm_allowed(p_org,p_entity,p_entity||'.read',false)
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  -- No normalized identifiers, contact arrays, weighted amounts, free text,
  -- arbitrary JSON, joined record labels or caller-specified sort/search.
  with candidate as materialized (
    (select r.id,jsonb_build_object('id',r.id,'first_name',r.first_name,'last_name',r.last_name,'full_name',r.full_name,'email',r.email,'phone',r.phone,'whatsapp',r.whatsapp,'job_title',r.job_title,'department',r.department,'preferred_channel',r.preferred_channel,'do_not_contact',r.do_not_contact,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.contacts r where p_entity='contacts' and r.organization_id=p_org and r.deleted_at is null and (p_record is not null or r.archived_at is null)
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'contacts','contacts.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'name',r.name,'legal_name',r.legal_name,'industry',r.industry,'website',r.website,'email',r.email,'phone',r.phone,'size_range',r.size_range,'segment',r.segment,'annual_revenue',r.annual_revenue,'tax_registration_number',r.tax_registration_number,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.companies r where p_entity='companies' and r.organization_id=p_org and r.deleted_at is null and (p_record is not null or r.archived_at is null)
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'companies','companies.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'name',r.name,'pipeline_id',r.pipeline_id,'stage_id',r.stage_id,'status',r.status,'value',r.value,'currency',r.currency,'probability',r.probability,'expected_close_date',r.expected_close_date,'won_at',r.won_at,'lost_at',r.lost_at,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.deals r where p_entity='deals' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'deals','deals.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
    union all
    (select r.id,jsonb_build_object('id',r.id,'item_type',r.item_type,'name',r.name,'sku',r.sku,'category_id',r.category_id,'unit_price',r.unit_price,'currency',r.currency,'tax_rate',r.tax_rate,'tax_category',r.tax_category,'unit',r.unit,'max_discount_percent',r.max_discount_percent,'status',r.status,'owner_id',r.owner_id,'created_at',r.created_at,'updated_at',r.updated_at) payload
     from public.products r where p_entity='products' and r.organization_id=p_org and r.deleted_at is null
       and (p_record is null or r.id=p_record)
       and private.crm_can(r.organization_id,'products','products.read',r.owner_id,false)
     order by r.id offset v_offset limit (v_limit+1))
  ), page as (
    select c.id,private.workspace_remove_hidden_projection(p_org,v_role,v_field_entity,v_super,c.payload) payload
    from candidate c order by c.id limit v_limit
  )
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(page.payload order by page.id) from page),'[]'::jsonb),
    'hasMore',(select count(*)>v_limit from candidate)
  ) into v_result;
  return v_result;
end;
$$;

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
      from public.leads l where l.organization_id=p_org and l.deleted_at is null and v_lead?'full_name'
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

create or replace function private.crm_parent_access(p_org uuid,p_entity text,p_id uuid,p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_org uuid; v_owner uuid; v_module text;
begin
 case p_entity
  when 'lead' then v_module:='leads'; select organization_id,owner_id into v_org,v_owner from public.leads where id=p_id and deleted_at is null;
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

create or replace function private.workspace_directory_tag_access(p_org uuid,p_entity text,p_id uuid,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_role uuid; v_super boolean; v_owner uuid; v_module text;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_id is null then return false; end if;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return false; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
    and f.entity=p_entity and (f.field='tags' or f.field='id')
    and (f.access='hidden' or (p_write and f.field='tags' and f.access='read'))) then return false; end if;
  v_module:=p_entity||'s';
  if p_entity='company' then
    v_module:='companies';
    select owner_id into v_owner from public.companies where organization_id=p_org and id=p_id and deleted_at is null and (not p_write or archived_at is null);
  else
    select owner_id into v_owner from public.contacts where organization_id=p_org and id=p_id and deleted_at is null and (not p_write or archived_at is null);
  end if;
  if not found then return false; end if;
  return private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    and (not p_write or private.crm_can(p_org,v_module,v_module||'.update',v_owner,true));
end; $$;

create or replace function public.workspace_profile_custom_text_editor(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_rows jsonb;
begin
  if p_entity is null or p_entity not in ('contact','company') or not private.module_enabled(p_org,'customization') then return null; end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields into v_owner,v_record from public.contacts where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null;
  else
    v_module:='companies';
    select owner_id,custom_fields into v_owner,v_record from public.companies where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object' or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'label',x.label,'labelAr',x.label_ar,'required',x.is_required,'value',x.value)
     order by x.sort_order,x.key),'[]'::jsonb) into v_rows from (
    select d.key,d.label,d.label_ar,d.sort_order,d.is_required,v_record->>d.key value from public.custom_field_definitions d
    where d.organization_id=p_org and d.entity=p_entity and d.is_active and d.field_type='text'
      and char_length(btrim(d.label)) between 1 and 200 and (d.label_ar is null or char_length(d.label_ar)<=200)
      and (not (v_record ? d.key) or jsonb_typeof(v_record->d.key)='null'
        or (jsonb_typeof(v_record->d.key)='string' and char_length(v_record->>d.key)<=2000))
      and private.workspace_profile_custom_key_allowed(p_org,p_entity,d.key)
    order by d.sort_order,d.key limit 40
  ) x;
  return v_rows;
end; $$;

create or replace function public.update_workspace_profile_custom_text(p_org uuid,p_entity text,p_id uuid,p_key text,p_previous text,p_value text)
returns text language plpgsql security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_new jsonb; d public.custom_field_definitions%rowtype;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_key is null or p_key !~ '^[a-z][a-z0-9_]{0,40}$'
     or coalesce(char_length(p_previous),0)>2000 or coalesce(char_length(p_value),0)>2000
     or not private.module_enabled(p_org,'customization') or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key)
    then perform private.forbid(); end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields into v_owner,v_record from public.contacts where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null for update;
  else
    v_module:='companies';
    select owner_id,custom_fields into v_owner,v_record from public.companies where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null for update;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object'
    or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true)
    or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key) then perform private.forbid(); end if;
  select * into d from public.custom_field_definitions where organization_id=p_org and entity=p_entity and key=p_key
    and is_active and field_type='text' for share;
  if not found then perform private.forbid(); end if;
  if v_record ? p_key and jsonb_typeof(v_record->p_key) not in ('string','null') then perform private.forbid(); end if;
  if v_record->>p_key is distinct from p_previous then return 'conflict'; end if;
  p_value:=nullif(btrim(p_value),'');
  if d.is_required and p_value is null then return 'required'; end if;
  if p_value is not null and private.workspace_custom_projection_value('text',to_jsonb(p_value),d.options) is null then return 'invalid'; end if;
  v_new:=case when p_value is null then v_record-p_key else jsonb_set(v_record,array[p_key],to_jsonb(p_value),true) end;
  if v_new=v_record then return 'unchanged'; end if;
  if octet_length(v_new::text)>50000 then return 'invalid'; end if;
  if p_entity='contact' then update public.contacts set custom_fields=v_new where organization_id=p_org and id=p_id;
  else update public.companies set custom_fields=v_new where organization_id=p_org and id=p_id; end if;
  perform private.log_audit('organization',p_org,'record.custom_text_updated',p_entity,p_id,null,jsonb_build_object('field_key',p_key));
  return 'saved';
end; $$;

create or replace function public.workspace_profile_custom_scalar_editor(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_revision timestamptz; v_rows jsonb;
begin
  if p_entity is null or p_entity not in ('contact','company') or not private.module_enabled(p_org,'customization') then return null; end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.contacts where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null;
  else
    v_module:='companies';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.companies where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object' or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true) then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'label',x.label,'labelAr',x.label_ar,'required',x.is_required,'value',x.value,'kind',x.field_type,'options',x.options,'revision',v_revision)
     order by x.sort_order,x.key),'[]'::jsonb) into v_rows from (
    select d.key,d.label,d.label_ar,d.sort_order,d.is_required,d.field_type,v_record->>d.key value,
      case when d.field_type='select' then d.options else '[]'::jsonb end options from public.custom_field_definitions d
    where d.organization_id=p_org and d.entity=p_entity and d.is_active and d.field_type in ('text','textarea','number','currency','date','boolean','select','email','phone','url')
      and (d.field_type<>'select' or private.workspace_profile_scalar_options_valid(d.options))
      and char_length(btrim(d.label)) between 1 and 200 and (d.label_ar is null or char_length(d.label_ar)<=200)
      and (not (v_record ? d.key) or jsonb_typeof(v_record->d.key)='null'
        or (char_length(v_record->>d.key)<=2000 and private.workspace_custom_projection_value(d.field_type,v_record->d.key,d.options) is not null))
      and private.workspace_profile_custom_key_allowed(p_org,p_entity,d.key)
    order by d.sort_order,d.key limit 40
  ) x;
  return v_rows;
end; $$;

create or replace function public.update_workspace_profile_custom_scalar(p_org uuid,p_entity text,p_id uuid,p_key text,p_kind text,p_revision timestamptz,p_previous text,p_value text)
returns text language plpgsql security definer set search_path='' as $$
declare v_module text; v_owner uuid; v_record jsonb; v_revision timestamptz; v_new jsonb; v_typed jsonb; d public.custom_field_definitions%rowtype;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_key is null or p_key !~ '^[a-z][a-z0-9_]{0,40}$'
     or p_revision is null or not isfinite(p_revision) or coalesce(char_length(p_previous),0)>2000 or coalesce(char_length(p_value),0)>2000
     or not private.module_enabled(p_org,'customization') or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key)
    then perform private.forbid(); end if;
  if p_entity='contact' then
    v_module:='contacts';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.contacts where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null for update;
  else
    v_module:='companies';
    select owner_id,custom_fields,updated_at into v_owner,v_record,v_revision from public.companies where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null for update;
  end if;
  if not found or jsonb_typeof(v_record) is distinct from 'object'
    or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    or not private.crm_can(p_org,v_module,v_module||'.update',v_owner,true)
    or not private.workspace_profile_custom_key_allowed(p_org,p_entity,p_key) then perform private.forbid(); end if;
  select * into d from public.custom_field_definitions where organization_id=p_org and entity=p_entity and key=p_key
    and is_active and field_type in ('text','textarea','number','currency','date','boolean','select','email','phone','url') for share;
  if not found then perform private.forbid(); end if;
  if v_revision is distinct from p_revision or d.field_type is distinct from p_kind
    or v_record->>p_key is distinct from p_previous then return 'conflict'; end if;
  if d.field_type='select' and not private.workspace_profile_scalar_options_valid(d.options) then return 'invalid'; end if;
  if v_record ? p_key and v_record->p_key <> 'null'::jsonb
    and private.workspace_custom_projection_value(d.field_type,v_record->p_key,d.options) is null then return 'invalid'; end if;
  p_value:=nullif(btrim(p_value,E' \t\r\n'),'');
  if d.is_required and p_value is null then return 'required'; end if;
  if p_value is not null then
    case
      when d.field_type='boolean' then
        if p_value not in ('true','false') then return 'invalid'; end if;
        v_typed:=to_jsonb(p_value::boolean);
      when d.field_type in ('number','currency') then
        if p_value !~ '^[+-]?([0-9]{1,25}([.][0-9]{1,20})?|[.][0-9]{1,20})$' then return 'invalid'; end if;
        v_typed:=to_jsonb(p_value::numeric);
      when d.field_type='email' then v_typed:=to_jsonb(lower(p_value));
      else v_typed:=to_jsonb(p_value);
    end case;
    if private.workspace_custom_projection_value(d.field_type,v_typed,d.options) is null then return 'invalid'; end if;
  end if;
  v_new:=case when p_value is null then v_record-p_key else jsonb_set(v_record,array[p_key],v_typed,true) end;
  if v_new=v_record then return 'unchanged'; end if;
  if octet_length(v_new::text)>50000 then return 'invalid'; end if;
  if p_entity='contact' then update public.contacts set custom_fields=v_new where organization_id=p_org and id=p_id;
  else update public.companies set custom_fields=v_new where organization_id=p_org and id=p_id; end if;
  perform private.log_audit('organization',p_org,'record.custom_scalar_updated',p_entity,p_id,null,jsonb_build_object('field_key',p_key));
  return 'saved';
end; $$;

create or replace function public.workspace_directory_duplicate_review(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid; v_super boolean; v_owner uuid; v_name text; v_email text; v_phone text;
  v_hidden text[]; v_module text; v_result jsonb;
  v_name_allowed boolean; v_email_allowed boolean; v_phone_allowed boolean;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_id is null then return null; end if;
  v_module:=case p_entity when 'contact' then 'contacts' else 'companies' end;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  select coalesce(array_agg(f.field),'{}'::text[]) into v_hidden
    from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role and f.entity=p_entity and f.access='hidden' and not v_super;
  if 'id'=any(v_hidden) then return null; end if;
  v_name_allowed:=case p_entity when 'contact' then not (v_hidden && array['full_name','first_name','last_name']) else not ('name'=any(v_hidden)) end;
  v_email_allowed:=not (v_hidden && array['email','emails','email_normalized']);
  v_phone_allowed:=not (v_hidden && array['phone','phones','phone_normalized','whatsapp']);
  if p_entity='contact' then
    select c.owner_id,
      case when v_email_allowed then nullif(c.email_normalized,'') end,
      case when v_phone_allowed and length(c.phone_normalized)>=7 then c.phone_normalized end
    into v_owner,v_email,v_phone from public.contacts c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null;
  else
    select c.owner_id,
      case when v_name_allowed then nullif(lower(btrim(c.name)),'') end,
      case when v_email_allowed then nullif(private.normalize_email(c.email::text),'') end
    into v_owner,v_name,v_email from public.companies c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null;
  end if;
  if not found or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false) then return null; end if;
  if p_entity='contact' then
    if not (v_email_allowed or v_phone_allowed) then return null; end if;
    select coalesce(jsonb_agg(item order by id),'[]'::jsonb) into v_result
      from (select c.id,jsonb_build_object('id',c.id,'label',case when v_name_allowed then c.full_name end,
        'archived',case when v_super or not (v_hidden && array['archive','archived_at']) then c.archived_at is not null end, 'email',coalesce(c.email_normalized=v_email,false),'phone',coalesce(c.phone_normalized=v_phone,false),'name',false) item
        from public.contacts c where c.organization_id=p_org and c.id<>p_id and c.deleted_at is null
        and (c.email_normalized=v_email or c.phone_normalized=v_phone)
        and private.crm_can(p_org,v_module,v_module||'.read',c.owner_id,false)
        order by c.id limit 6) s;
  else
    if not (v_name_allowed or v_email_allowed) then return null; end if;
    select coalesce(jsonb_agg(item order by id),'[]'::jsonb) into v_result
      from (select c.id,jsonb_build_object('id',c.id,'label',case when v_name_allowed then c.name end,
        'archived',case when v_super or not (v_hidden && array['archive','archived_at','updated_at']) then c.archived_at is not null end, 'email',coalesce(private.normalize_email(c.email::text)=v_email,false),'phone',false,
        'name',coalesce(lower(btrim(c.name))=v_name,false)) item
        from public.companies c where c.organization_id=p_org and c.id<>p_id and c.deleted_at is null
        and (lower(btrim(c.name))=v_name or private.normalize_email(c.email::text)=v_email)
        and private.crm_can(p_org,v_module,v_module||'.read',c.owner_id,false)
        order by c.id limit 6) s;
  end if;
  return v_result;
end; $$;

