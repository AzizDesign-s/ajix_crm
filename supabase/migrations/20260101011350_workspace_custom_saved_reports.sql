-- Only workspace/account-owned report definitions, with legacy rolling RPC compatibility.
alter table private.workspace_saved_reports
  alter column range_days drop not null,
  add column range_start date,
  add column range_end date,
  add constraint workspace_saved_report_range_shape check (
    (range_days is not null and range_start is null and range_end is null)
    or (range_days is null and range_start is not null and range_end is not null
      and range_start between date '0001-01-01' and date '9999-12-31'
      and range_end between range_start and date '9999-12-31'
      and range_end - range_start between 0 and 364
      and report_kind not in ('pipeline','forecast'))
  );

-- Save capacity stays serialized even under REPEATABLE READ, across both public methods.
create table private.workspace_saved_report_generations (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null default 1,
  primary key (organization_id,user_id)
);
alter table private.workspace_saved_report_generations enable row level security;
revoke all on private.workspace_saved_report_generations from public,anon,authenticated,service_role;

create function private.workspace_save_report_definition(
  p_org uuid,p_name text,p_kind text,p_days integer,p_start date,p_end date
) returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null or not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=v_user and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;
  if p_start is not null or p_end is not null then
    if p_days is not null or p_start is null or p_end is null
      or p_kind is null or p_kind not in ('leads_by_status','lead_sources','conversion','won_lost','sales_performance','quotations','activities','team_performance')
      or p_start not between date '0001-01-01' and date '9999-12-31'
      or p_end not between p_start and date '9999-12-31'
      or p_end-p_start not between 0 and 364
      then raise exception 'Invalid report date definition.' using errcode='22023'; end if;
    if (p_kind in ('won_lost','sales_performance','team_performance') and
      (not private.workspace_field_visible(p_org,'deal','value') or not private.workspace_field_visible(p_org,'deal','currency')))
      or (p_kind in ('sales_performance','team_performance') and not private.workspace_field_visible(p_org,'deal','owner_id'))
      or (p_kind='team_performance' and not private.workspace_field_visible(p_org,'lead','owner_id'))
      or (p_kind='quotations' and (not private.workspace_field_visible(p_org,'quotation','total')
        or not private.workspace_field_visible(p_org,'quotation','currency')))
      then perform private.forbid(); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('workspace_saved_reports:'||p_org::text||':'||v_user::text,0));
  insert into private.workspace_saved_report_generations(organization_id,user_id) values(p_org,v_user)
    on conflict(organization_id,user_id) do update set revision=workspace_saved_report_generations.revision+1;
  if (select count(*) from private.workspace_saved_reports r where r.organization_id=p_org and r.user_id=v_user) >= 10
    then perform private.fail('Saved report limit reached.'); end if;
  insert into private.workspace_saved_reports(organization_id,user_id,name,report_kind,range_days,range_start,range_end)
    values(p_org,v_user,btrim(p_name),p_kind,p_days,p_start,p_end);
end;
$$;
revoke all on function private.workspace_save_report_definition(uuid,text,text,integer,date,date) from public,anon,authenticated,service_role;

create or replace function public.workspace_save_report(p_org uuid,p_name text,p_kind text,p_days integer)
returns void language sql security definer set search_path='' as $$
  select private.workspace_save_report_definition(p_org,p_name,p_kind,p_days,null,null);
$$;

create function public.workspace_save_custom_report(p_org uuid,p_name text,p_kind text,p_start date,p_end date)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_start is null or p_end is null then
    raise exception 'Both report dates are required.' using errcode='22023';
  end if;
  perform private.workspace_save_report_definition(p_org,p_name,p_kind,null,p_start,p_end);
end;
$$;

create or replace function public.workspace_saved_reports(p_org uuid)
returns table(id uuid,name text,report_kind text,range_days integer)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(private.has_permission(p_org,'reports.read'),false)
      or not coalesce(private.module_enabled(p_org,'reports'),false)
    then perform private.forbid(); end if;
  return query select r.id,r.name,r.report_kind,r.range_days
    from private.workspace_saved_reports r
    where r.organization_id=p_org and r.user_id=(select auth.uid()) and r.range_days is not null
    order by r.name,r.id;
end;
$$;

create function public.workspace_saved_report_definitions(p_org uuid)
returns table(id uuid,name text,report_kind text,range_days integer,range_start date,range_end date)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false)
    or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full')
    then perform private.forbid(); end if;
  return query select r.id,r.name,r.report_kind,r.range_days,r.range_start,r.range_end
    from private.workspace_saved_reports r
    where r.organization_id=p_org and r.user_id=(select auth.uid())
    order by r.name,r.id limit 10;
end;
$$;
revoke all on function public.workspace_save_custom_report(uuid,text,text,date,date),
  public.workspace_saved_report_definitions(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_save_custom_report(uuid,text,text,date,date),
  public.workspace_saved_report_definitions(uuid) to authenticated;

