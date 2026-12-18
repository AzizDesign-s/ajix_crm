-- Return current workspace quota data only, never memberships, object names or customer records.
create or replace function public.platform_usage_limits(
  p_search text default '', p_status text default null, p_offset int default 0, p_limit int default 25
)
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_search text := lower(left(btrim(coalesce(p_search, '')), 100));
  v_offset int := greatest(0, least(coalesce(p_offset, 0), 1000000));
  v_limit int := greatest(1, least(coalesce(p_limit, 25), 100));
  v_result jsonb;
begin
  if not private.has_platform_permission('organizations.read')
     or not private.has_platform_permission('subscriptions.read') then
    perform private.forbid();
  end if;
  if p_status is not null and p_status not in ('within', 'near', 'full', 'inactive', 'unknown', 'unlimited') then
    raise exception 'Invalid usage filter.' using errcode = '22023';
  end if;

  with candidates as materialized (
    select o.id, o.name, o.slug, o.status::text as workspace_status, o.storage_used_bytes,
           s.status::text as subscription_status, s.user_limit as seat_limit,
           s.storage_limit_mb::bigint * 1048576 as storage_limit_bytes
    from public.organizations o
    left join public.subscriptions s on s.organization_id = o.id
      and s.status in ('active', 'trialing', 'grace', 'suspended')
    where v_search = '' or strpos(lower(o.name), v_search) > 0 or strpos(o.slug, v_search) > 0
  ), seat_counts as (
    select m.organization_id, count(*) as active_seats
    from public.organization_memberships m join candidates c on c.id = m.organization_id
    where m.status = 'active' group by m.organization_id
  ), measured as (
    select c.*, coalesce(s.active_seats, 0) as active_seats
    from candidates c left join seat_counts s on s.organization_id = c.id
  ), classified as materialized (
    select m.*, case
      when workspace_status <> 'active' or subscription_status = 'suspended' then 'inactive'
      when subscription_status is null then 'unknown'
      when seat_limit is null and storage_limit_bytes is null then 'unlimited'
      when active_seats >= seat_limit or storage_used_bytes >= storage_limit_bytes then 'full'
      when active_seats >= seat_limit::numeric * 0.8 or storage_used_bytes >= storage_limit_bytes::numeric * 0.8 then 'near'
      else 'within'
    end as usage_status
    from measured m
  ), filtered as materialized (
    select c.*, case usage_status when 'full' then 1 when 'near' then 2 when 'unknown' then 3
      when 'within' then 4 when 'unlimited' then 5 else 6 end as priority
    from classified c where p_status is null or usage_status = p_status
  ), visible as (
    select * from filtered order by priority, lower(name), id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'measured_at', statement_timestamp(),
    'rows', coalesce((select jsonb_agg(to_jsonb(v) - 'priority' order by priority, lower(name), id) from visible v), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.platform_usage_limits(text,text,int,int) from public, anon, authenticated;
grant execute on function public.platform_usage_limits(text,text,int,int) to authenticated;
