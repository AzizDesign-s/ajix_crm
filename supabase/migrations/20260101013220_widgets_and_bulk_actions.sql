-- Approval, notification and lead conversion widgets; bulk tags and bulk contact/company archive.
CREATE OR REPLACE FUNCTION private.workspace_dashboard_all_widget_ids()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select array['lead-metrics','deal-metrics','quote-metrics','activity-metrics','pipeline','agenda','lead-status','lead-sources','leaderboard','won-trend','recent','directory-metrics','subscription-capacity','monthly-target','approvals','notifications','lead-conversion']::text[];
$function$
;
CREATE OR REPLACE FUNCTION private.workspace_dashboard_widget_ids(p_org uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with access_flags as (
    select coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false) dashboard,
           coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false) leads,
           coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false) deals,
           coalesce(private.crm_allowed(p_org,'quotations','quotations.read',false),false) quotations,
           coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false) activities
  ), visible as (
    select access_flags.*,
      deals and private.workspace_field_visible(p_org,'deal','status') is true deal_active,
      deals and not exists (
        select 1 from unnest(array['status','value','currency','stage_id']) f(name)
        where private.workspace_field_visible(p_org,'deal',f.name) is not true
      ) deal_pipeline,
      deals and not exists (
        select 1 from unnest(array['status','value','currency','won_at']) f(name)
        where private.workspace_field_visible(p_org,'deal',f.name) is not true
      ) deal_won,
      leads and not exists (
        select 1 from unnest(array['source_id','source','source_key','source_name']) f(name)
        where not private.workspace_field_visible(p_org,'lead',f.name)
      ) lead_sources,
      deals and private.permission_scope(p_org,'deals.read') in ('team','all')
        and not exists (
          select 1 from unnest(array['value','currency','owner_id','status','won_at']) f(name)
          where not private.workspace_field_visible(p_org,'deal',f.name)
        )
        and private.workspace_field_visible(p_org,'profile','full_name')
        and private.workspace_field_visible(p_org,'employee','full_name') leaderboard
    from access_flags
  )
  select coalesce(array_agg(w.id order by w.priority) filter(where v.dashboard and w.allowed),array[]::text[])
  from visible v cross join lateral(values
    (1,'lead-metrics',v.leads),(2,'deal-metrics',v.deal_active),(3,'quote-metrics',v.quotations),
    (4,'activity-metrics',v.activities),(5,'pipeline',v.deal_pipeline),(6,'agenda',v.activities),
    (7,'lead-status',v.leads),(8,'lead-sources',v.lead_sources),(9,'leaderboard',v.leaderboard),
    (10,'won-trend',v.deal_won),(11,'recent',v.leads or v.deals or v.quotations),
    (12,'directory-metrics',(private.crm_allowed(p_org,'contacts','contacts.read',false) is true and private.workspace_field_visible(p_org,'contact','id') is true and private.workspace_field_visible(p_org,'contact','archived_at') is true) or (private.crm_allowed(p_org,'companies','companies.read',false) is true and private.workspace_field_visible(p_org,'company','id') is true and private.workspace_field_visible(p_org,'company','archived_at') is true)),
    (13,'subscription-capacity',private.crm_allowed(p_org,'settings','settings.manage',false) is true),
    (14,'monthly-target',v.deals
      and private.crm_allowed(p_org,'reports','reports.read',false) is true
      and private.permission_scope(p_org,'reports.read')='all'::public.record_scope
      and private.permission_scope(p_org,'deals.read')='all'::public.record_scope
      and not exists (
        select 1 from unnest(array['status','value','currency','probability','expected_close_date','won_at','stage_id','pipeline_id']) f(name)
        where private.workspace_field_visible(p_org,'deal',f.name) is not true
      ))
    ,(15,'approvals',v.quotations and private.crm_allowed(p_org,'quotations','quotations.approve',false) is true),
    (16,'notifications',true),
    (17,'lead-conversion',v.leads and private.workspace_field_visible(p_org,'lead','created_at') is true and private.workspace_field_visible(p_org,'lead','converted_at') is true)
  ) w(priority,id,allowed);
$function$
;

create function private.workspace_bulk_tag_access(p_org uuid,p_entity text,p_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare v_owner uuid;
begin
  if p_entity in ('contact','company') then return private.workspace_directory_tag_access(p_org,p_entity,p_id,true); end if;
  if p_entity is distinct from 'lead' or not private.has_full_workspace_membership(p_org)
    or exists(select 1 from public.organization_memberships m
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id and not r.is_superuser
      join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and f.entity='lead'
        and ((f.field='id' and f.access='hidden') or (f.field='tags' and f.access in ('hidden','read'))))
    then return false; end if;
  select owner_id into v_owner from public.leads
    where organization_id=p_org and id=p_id and deleted_at is null and archived_at is null;
  return found and coalesce(private.crm_can(p_org,'leads','leads.read',v_owner,false)
    and private.crm_can(p_org,'leads','leads.update',v_owner,true),false);
end $$;

-- Adds or removes one tag on up to 500 records. Records the caller may not change are counted as skipped, never named.
create function public.workspace_bulk_tag(p_org uuid,p_entity text,p_ids uuid[],p_tag uuid,p_add boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_requested int; v_updated int:=0; v_unchanged int:=0; v_module text; v_rows int;
begin
  v_module:=case p_entity when 'lead' then 'leads' when 'contact' then 'contacts' when 'company' then 'companies' end;
  if v_module is null or p_add is null or private.crm_allowed(p_org,v_module,v_module||'.update',true) is not true
    then perform private.forbid(); end if;
  v_requested:=coalesce(cardinality(p_ids),0);
  if v_requested not between 1 and 500 or array_position(p_ids,null) is not null
    or (select count(distinct x) from unnest(p_ids) x)<>v_requested then perform private.fail('Invalid tag request.'); end if;
  perform 1 from public.tags where organization_id=p_org and id=p_tag for key share;
  if not found then perform private.forbid(); end if;
  for v_id in select x from unnest(p_ids) x order by x loop
    if p_entity='lead' then perform 1 from public.leads where organization_id=p_org and id=v_id for update;
    elsif p_entity='contact' then perform 1 from public.contacts where organization_id=p_org and id=v_id for update;
    else perform 1 from public.companies where organization_id=p_org and id=v_id for update; end if;
    continue when not found or private.workspace_bulk_tag_access(p_org,p_entity,v_id) is not true;
    if p_add then
      if exists(select 1 from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=v_id and tag_id=p_tag)
        then v_unchanged:=v_unchanged+1; continue; end if;
      continue when (select count(*) from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=v_id)>=30;
      insert into public.record_tags(organization_id,tag_id,entity_type,entity_id) values(p_org,p_tag,p_entity,v_id) on conflict do nothing;
    else
      delete from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=v_id and tag_id=p_tag;
    end if;
    get diagnostics v_rows=row_count;
    if v_rows=0 then v_unchanged:=v_unchanged+1; continue; end if;
    v_updated:=v_updated+1;
    perform private.log_audit('organization',p_org,case when p_add then 'record.tag_added' else 'record.tag_removed' end,
      p_entity,v_id,null,jsonb_build_object('tag_id',p_tag,'bulk',true));
  end loop;
  return jsonb_build_object('requested',v_requested,'updated',v_updated,'unchanged',v_unchanged,'skipped',v_requested-v_updated-v_unchanged);
end $$;

-- Reuses the single-record archive rules, so a changed or forbidden record is skipped rather than archived.
create function public.workspace_bulk_directory_archive(p_org uuid,p_entity text,p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare item record; v_requested int; v_updated int:=0; v_unchanged int:=0; v_result text;
begin
  if p_items is null or jsonb_typeof(p_items)<>'array' then perform private.fail('Invalid archive request.'); end if;
  v_requested:=jsonb_array_length(p_items);
  if p_entity is null or p_entity not in ('contact','company') or v_requested not between 1 and 100
    or exists(select 1 from jsonb_to_recordset(p_items) x(id uuid,revision timestamptz) where x.id is null or x.revision is null)
    or (select count(distinct x.id) from jsonb_to_recordset(p_items) x(id uuid,revision timestamptz))<>v_requested
    then perform private.fail('Invalid archive request.'); end if;
  if (case p_entity when 'contact' then private.contact_archive_access(p_org,true) else private.company_archive_access(p_org,true) end) is not true
    then perform private.forbid(); end if;
  for item in select x.id,x.revision from jsonb_to_recordset(p_items) x(id uuid,revision timestamptz) order by x.id loop
    begin
      v_result:=case p_entity when 'contact' then public.set_workspace_contact_archive(p_org,item.id,item.revision,true)
        else public.set_workspace_company_archive(p_org,item.id,item.revision,true) end;
    exception when insufficient_privilege then v_result:='skipped'; end;
    if v_result='saved' then v_updated:=v_updated+1; elsif v_result='unchanged' then v_unchanged:=v_unchanged+1; end if;
  end loop;
  return jsonb_build_object('requested',v_requested,'updated',v_updated,'unchanged',v_unchanged,'skipped',v_requested-v_updated-v_unchanged);
end $$;

revoke all on function private.workspace_bulk_tag_access(uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.workspace_bulk_tag(uuid,text,uuid[],uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.workspace_bulk_directory_archive(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_bulk_tag(uuid,text,uuid[],uuid,boolean) to authenticated;
grant execute on function public.workspace_bulk_directory_archive(uuid,text,jsonb) to authenticated;
