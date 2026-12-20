create table private.platform_workspace_usage_daily (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  day_slot smallint not null check (day_slot between 0 and 29),
  day_utc date not null,
  sampled_at timestamptz not null,
  active_seats bigint not null check (active_seats >= 0),
  storage_bytes bigint not null check (storage_bytes >= 0),
  primary key (organization_id, day_slot)
);
alter table private.platform_workspace_usage_daily enable row level security;
revoke all on private.platform_workspace_usage_daily from public, anon, authenticated, service_role;

-- Runs only alongside the existing authorized snapshot capture; no new scheduler or backfill.
create function private.capture_workspace_usage_from_platform_snapshot()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.platform_workspace_usage_daily as previous
    (organization_id,day_slot,day_utc,sampled_at,active_seats,storage_bytes)
  select o.id,new.day_slot,new.day_utc,new.sampled_at,coalesce(seats.n,0),o.storage_used_bytes
  from public.organizations o left join (
    select m.organization_id,count(*) as n from public.organization_memberships m
    where m.status='active' group by m.organization_id
  ) seats on seats.organization_id = o.id
  on conflict (organization_id,day_slot) do update set
    day_utc=excluded.day_utc,sampled_at=excluded.sampled_at,active_seats=excluded.active_seats,storage_bytes=excluded.storage_bytes
  where excluded.sampled_at >= previous.sampled_at;
  return new;
end;
$$;
revoke all on function private.capture_workspace_usage_from_platform_snapshot() from public,anon,authenticated,service_role;
create trigger capture_workspace_usage_snapshot
after insert or update on private.platform_usage_daily
for each row execute function private.capture_workspace_usage_from_platform_snapshot();

create function public.platform_workspace_usage_history(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare today date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read')) then
    perform private.forbid();
  end if;
  return (
    select jsonb_build_object('workspace',o.name,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('day_utc',u.day_utc,'active_seats',u.active_seats,'storage_bytes',u.storage_bytes)
        order by u.day_utc desc)
      from private.platform_workspace_usage_daily u
      where u.organization_id=o.id and u.day_utc between today-29 and today
    ),'[]'::jsonb))
    from public.organizations o where o.id=p_org
  );
end;
$$;
revoke all on function public.platform_workspace_usage_history(uuid) from public,anon,authenticated,service_role;
grant execute on function public.platform_workspace_usage_history(uuid) to authenticated;
