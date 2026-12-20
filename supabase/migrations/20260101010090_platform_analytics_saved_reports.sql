-- Private report definitions only, never report data, sharing or scheduled delivery.
create table private.platform_analytics_saved_reports (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  reports jsonb not null default '[]'
);
alter table private.platform_analytics_saved_reports enable row level security;
revoke all on private.platform_analytics_saved_reports from public,anon,authenticated;

create function public.read_platform_analytics_reports()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  select jsonb_build_object('revision',p.revision,'reports',p.reports) into result
  from private.platform_analytics_saved_reports p where p.user_id=(select auth.uid());
  return coalesce(result,'{"revision":0,"reports":[]}'::jsonb);
end;
$$;

create function public.save_platform_analytics_reports(p_revision integer, p_reports jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  definition jsonb;
  start_day date;
  end_day date;
begin
  if not private.has_platform_permission('analytics.read') then perform private.forbid(); end if;
  if p_revision is null or p_revision < 0 or jsonb_typeof(p_reports) is distinct from 'array'
    then perform private.fail('Invalid saved reports.'); end if;
  if pg_column_size(p_reports)>1800 or jsonb_array_length(p_reports)>5
    then perform private.fail('Invalid saved reports.'); end if;
  for item in select value from jsonb_array_elements(p_reports) loop
    definition := item->'definition';
    if jsonb_typeof(item) is distinct from 'object' or (item-'name'-'definition')<>'{}'::jsonb
      or jsonb_typeof(item->'name') is distinct from 'string' or length(trim(item->>'name')) not between 1 and 40
      or trim(item->>'name') <> item->>'name' or (item->>'name') ~ '[[:cntrl:]]'
      or jsonb_typeof(definition) is distinct from 'object'
      or (definition-'from'-'through'-'currency'-'metrics')<>'{}'::jsonb
      or not coalesce((definition->>'from') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false)
      or not coalesce((definition->>'through') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',false)
      or not coalesce((definition->>'currency') ~ '^[A-Z]{3}$',false)
      or jsonb_typeof(definition->'metrics') is distinct from 'array'
      then perform private.fail('Invalid saved report.'); end if;
    if jsonb_array_length(definition->'metrics') not between 1 and 3
      or not ('["new_organizations","invoiced","collected"]'::jsonb @> (definition->'metrics'))
      or jsonb_array_length(definition->'metrics') <> (select count(distinct e.value) from jsonb_array_elements(definition->'metrics') e)
      then perform private.fail('Invalid report metrics.'); end if;
    start_day := (definition->>'from')::date;
    end_day := (definition->>'through')::date;
    if start_day < date '2000-01-01' or end_day > (statement_timestamp() at time zone 'UTC')::date
      or end_day-start_day not between 0 and 365 then perform private.fail('Invalid report date range.'); end if;
    -- Preserve an existing saved view if a previously valid currency is later removed.
    if definition->>'currency' <> 'AED' and not exists (
      select 1 from public.billing_invoices i where i.currency=definition->>'currency'
        and i.status not in ('draft','void')
    ) and not exists (
      select 1 from private.platform_analytics_saved_reports p
      cross join lateral jsonb_array_elements(p.reports) e
      where p.user_id=(select auth.uid()) and e.value->'definition'=definition
    ) then perform private.fail('Unsupported report currency.'); end if;
  end loop;
  if jsonb_array_length(p_reports) <> (select count(distinct (e.value->>'name')) from jsonb_array_elements(p_reports) e)
    then perform private.fail('Report names must be unique.'); end if;
  insert into private.platform_analytics_saved_reports(user_id) values ((select auth.uid())) on conflict do nothing;
  update private.platform_analytics_saved_reports p set reports=p_reports,revision=p.revision+1
  where p.user_id=(select auth.uid()) and p.revision=p_revision;
  if not found then raise exception 'Saved reports have changed.' using errcode='40001'; end if;
  return jsonb_build_object('revision',p_revision+1,'reports',p_reports);
end;
$$;
revoke all on function public.read_platform_analytics_reports(),public.save_platform_analytics_reports(integer,jsonb) from public,anon,authenticated;
grant execute on function public.read_platform_analytics_reports(),public.save_platform_analytics_reports(integer,jsonb) to authenticated;
