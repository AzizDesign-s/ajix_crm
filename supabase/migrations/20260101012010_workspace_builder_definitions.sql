create function private.workspace_validate_builder_definition(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns text language plpgsql stable security definer set search_path='' as $validate$
declare report_key text; available text[];
begin
  if not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false) then perform private.forbid(); end if;
  if p_start is null or p_end is null or p_start not between date '0001-01-01' and date '9999-12-31'
    or p_end not between p_start and date '9999-12-31' or p_end-p_start not between 0 and 364
    or p_metrics is null or cardinality(p_metrics) not between 1 and 3 then
    raise exception 'Invalid custom report definition' using errcode='22023'; end if;
  if p_dataset='leads' then
    report_key:='leads_by_status'; available:=array['count'];
    if not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
      or not private.workspace_field_visible(p_org,'lead','status_id')
      or not private.workspace_field_visible(p_org,'lead','created_at') then perform private.forbid(); end if;
  elsif p_dataset='activities' then
    report_key:='activities'; available:=array['total','completed','overdue'];
    if not coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false)
      or not private.workspace_field_visible(p_org,'activity','type')
      or not private.workspace_field_visible(p_org,'activity','created_at')
      or (p_metrics && array['completed','overdue'] and not private.workspace_field_visible(p_org,'activity','status'))
      or ('overdue'=any(p_metrics) and not private.workspace_field_visible(p_org,'activity','due_at')) then perform private.forbid(); end if;
  else
    raise exception 'Invalid custom report dataset' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_metrics) k(value) where k.value is null or not (k.value=any(available)))
    or cardinality(p_metrics)<>(select count(distinct k.value) from unnest(p_metrics) k(value))
    then raise exception 'Invalid custom report metrics' using errcode='22023'; end if;
  return report_key;
end;
$validate$;
create or replace function public.preview_workspace_custom_report(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $preview$
declare report_key text; source jsonb;
begin
  report_key:=private.workspace_validate_builder_definition(p_org,p_dataset,p_metrics,p_start,p_end);
  source:=public.crm_report(p_org,report_key,(p_start::timestamp at time zone 'UTC'),
    ((p_end+1)::timestamp at time zone 'UTC')-interval '1 microsecond','{}'::jsonb)->'rows';
  if source is null or jsonb_typeof(source)<>'array' then return null; end if;
  return jsonb_build_object('truncated',jsonb_array_length(source)>50,'rows',coalesce((
    select jsonb_agg(jsonb_build_object('label',a.row->>'label','values',(
      select jsonb_object_agg(k.value,a.row->k.value) from unnest(p_metrics) k(value))) order by a.ord)
    from (select row,ord from jsonb_array_elements(source) with ordinality j(row,ord) limit 50) a
  ),'[]'::jsonb));
end;
$preview$;
-- Private builder configurations only. No report output, exports, records or sharing.
create table private.workspace_builder_definitions(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(char_length(btrim(name)) between 1 and 50),
  dataset text not null check(dataset in ('leads','activities')),
  metrics text[] not null check(array_ndims(metrics)=1 and cardinality(metrics) between 1 and 3
    and array_position(metrics,null) is null
    and ((dataset='leads' and metrics=array['count']) or (dataset='activities' and metrics<@array['total','completed','overdue']))),
  start_date date not null check(start_date between date '0001-01-01' and date '9999-12-31'),
  end_date date not null check(end_date between start_date and date '9999-12-31' and end_date-start_date between 0 and 364),
  created_at timestamptz not null default statement_timestamp()
);
create index workspace_builder_definitions_owner on private.workspace_builder_definitions(organization_id,user_id,created_at desc,id);
alter table private.workspace_builder_definitions enable row level security;
revoke all on private.workspace_builder_definitions from public,anon,authenticated,service_role;

create function private.require_workspace_builder_definitions(p_org uuid)
returns void language plpgsql stable security definer set search_path='' as $defs$
begin
  if (select auth.uid()) is null or not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full') then perform private.forbid(); end if;
end;
$defs$;

create function public.workspace_builder_definitions(p_org uuid,p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $defs$
begin
  perform private.require_workspace_builder_definitions(p_org);
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id) from
    (select id,name,dataset,metrics,start_date,end_date,created_at from private.workspace_builder_definitions
      where organization_id=p_org and user_id=(select auth.uid()) and (p_id is null or id=p_id)
      order by created_at desc,id limit 10) r),'[]'::jsonb);
end;
$defs$;

create function public.change_workspace_builder_definition(p_org uuid,p_intent text,p_id uuid default null,
  p_name text default null,p_dataset text default null,p_metrics text[] default null,
  p_start date default null,p_end date default null)
returns text language plpgsql security definer set search_path='' as $defs$
declare v_user uuid:=(select auth.uid());
begin
  perform private.require_workspace_builder_definitions(p_org);
  if p_intent is null or p_intent not in ('save','rename','delete') then
    raise exception 'Invalid saved definition action' using errcode='22023'; end if;
  if p_intent in ('save','rename') and (p_name is null or char_length(p_name)>100 or char_length(btrim(p_name)) not between 1 and 50) then
    raise exception 'Invalid saved definition name' using errcode='22023'; end if;
  if p_intent='save' then
    perform private.workspace_validate_builder_definition(p_org,p_dataset,p_metrics,p_start,p_end);
    perform pg_advisory_xact_lock(hashtextextended('workspace_saved_reports:'||p_org::text||':'||v_user::text,0));
    insert into private.workspace_saved_report_generations(organization_id,user_id) values(p_org,v_user)
      on conflict(organization_id,user_id) do update set revision=workspace_saved_report_generations.revision+1;
    perform private.require_workspace_builder_definitions(p_org);
    perform private.workspace_validate_builder_definition(p_org,p_dataset,p_metrics,p_start,p_end);
    if (select count(*) from private.workspace_builder_definitions r where r.organization_id=p_org and r.user_id=v_user)>=10
      then return 'limit'; end if;
    insert into private.workspace_builder_definitions(organization_id,user_id,name,dataset,metrics,start_date,end_date)
      values(p_org,v_user,btrim(p_name),p_dataset,p_metrics,p_start,p_end);
    return 'saved';
  elsif p_intent='rename' then
    update private.workspace_builder_definitions set name=btrim(p_name)
      where id=p_id and organization_id=p_org and user_id=v_user;
    if found then return 'renamed'; end if;
  else
    delete from private.workspace_builder_definitions where id=p_id and organization_id=p_org and user_id=v_user;
    if found then return 'deleted'; end if;
  end if;
  return 'not_found';
end;
$defs$;

revoke all on function private.require_workspace_builder_definitions(uuid),private.workspace_validate_builder_definition(uuid,text,text[],date,date),
  public.workspace_builder_definitions(uuid,uuid),public.change_workspace_builder_definition(uuid,text,uuid,text,text,text[],date,date)
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_builder_definitions(uuid,uuid),
  public.change_workspace_builder_definition(uuid,text,uuid,text,text,text[],date,date) to authenticated;
