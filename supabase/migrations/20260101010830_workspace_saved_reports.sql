-- Personal report definitions; report execution still goes through crm_report.
create table private.workspace_saved_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  report_kind text not null check (report_kind in (
    'leads_by_status','lead_sources','conversion','pipeline','won_lost',
    'sales_performance','forecast','quotations','activities','team_performance'
  )),
  range_days integer not null check (range_days in (7,30,90,365)),
  unique (organization_id,user_id,name),
  check (char_length(name) between 1 and 50 and name = btrim(name) and name !~ '[[:cntrl:]]')
);
alter table private.workspace_saved_reports enable row level security;
revoke all on private.workspace_saved_reports from public,anon,authenticated;

create function public.workspace_saved_reports(p_org uuid)
returns table(id uuid, name text, report_kind text, range_days integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(private.has_permission(p_org,'reports.read'),false)
      or not coalesce(private.module_enabled(p_org,'reports'),false)
    then perform private.forbid(); end if;
  return query select r.id,r.name,r.report_kind,r.range_days
    from private.workspace_saved_reports r
    where r.organization_id=p_org and r.user_id=auth.uid()
    order by r.name,r.id;
end;
$$;

create function public.workspace_save_report(p_org uuid,p_name text,p_kind text,p_days integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(private.has_permission(p_org,'reports.read'),false)
      or not coalesce(private.module_enabled(p_org,'reports'),false)
    then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended('workspace_saved_reports:'||p_org::text||':'||auth.uid()::text,0));
  if (select count(*) from private.workspace_saved_reports r where r.organization_id=p_org and r.user_id=auth.uid()) >= 10
    then perform private.fail('Saved report limit reached.'); end if;
  insert into private.workspace_saved_reports(organization_id,user_id,name,report_kind,range_days)
    values(p_org,auth.uid(),btrim(p_name),p_kind,p_days);
end;
$$;

create function public.workspace_delete_saved_report(p_org uuid,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(private.has_permission(p_org,'reports.read'),false)
      or not coalesce(private.module_enabled(p_org,'reports'),false)
    then perform private.forbid(); end if;
  delete from private.workspace_saved_reports r
    where r.organization_id=p_org and r.user_id=auth.uid() and r.id=p_id;
end;
$$;

revoke all on function public.workspace_saved_reports(uuid),
  public.workspace_save_report(uuid,text,text,integer),public.workspace_delete_saved_report(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.workspace_saved_reports(uuid),
  public.workspace_save_report(uuid,text,text,integer),public.workspace_delete_saved_report(uuid,uuid) to authenticated;
