-- Provide a read-only platform projection. Raw change values, free-text
-- notes, IP addresses and user agents are deliberately outside this API.
create or replace function public.platform_audit_read(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_scope text;
  v_organization_id uuid;
  v_actor text;
  v_query text;
  v_from date;
  v_to date;
  v_limit int;
  v_offset int;
  v_read_org boolean;
  v_result jsonb;
begin
  if not private.has_platform_permission('audit.read') then
    raise exception 'You do not have permission to read the platform audit.' using errcode = '42501';
  end if;
  v_scope := nullif(p ->> 'scope', '');
  v_actor := nullif(p ->> 'actor_type', '');
  v_query := lower(left(btrim(coalesce(p ->> 'q','')), 100));
  v_from := nullif(p ->> 'from', '')::date;
  v_to := nullif(p ->> 'to', '')::date;
  v_limit := least(100, greatest(1, coalesce((p ->> 'limit')::int, 25)));
  v_offset := least(100000, greatest(0, coalesce((p ->> 'offset')::int, 0)));
  if (v_scope is not null and v_scope not in ('platform','organization'))
     or (v_actor is not null and v_actor not in ('system','platform','user','support','integration'))
     or (v_from is not null and (v_from not between date '0001-01-01' and date '9999-12-31'))
     or (v_to is not null and (v_to not between date '0001-01-01' and date '9999-12-31'))
     or (v_from is not null and v_to is not null and v_from > v_to) then
    raise exception 'Invalid audit filters.';
  end if;
  v_read_org := private.has_platform_permission('organizations.read');
  if p ->> 'organization_id' is not null then
    if not v_read_org then
      raise exception 'You do not have permission to filter by organization.' using errcode = '42501';
    end if;
    if (p ->> 'organization_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid organization filter.' using errcode = '22023';
    end if;
    v_organization_id := (p ->> 'organization_id')::uuid;
  end if;

  with matches as (
    select l.id, l.created_at
    from public.audit_logs l
    where (v_scope is null or l.scope = v_scope)
      and (v_organization_id is null or l.organization_id = v_organization_id)
      and (v_actor is null or l.actor_type = v_actor)
      and (v_from is null or l.created_at >= (v_from::timestamp at time zone 'UTC'))
      and (v_to is null or l.created_at < ((v_to + 1)::timestamp at time zone 'UTC'))
      and (v_query = '' or strpos(lower(l.action), v_query) > 0 or strpos(lower(coalesce(l.entity_type,'')), v_query) > 0)
  ),
  result_page as (
    select id from matches order by created_at desc, id desc limit v_limit offset v_offset
  ),
  visible as (
    select l.id, l.created_at, l.scope, left(l.action, 160) as action,
      left(l.entity_type, 80) as entity_type, l.entity_id, l.actor_id, l.actor_type,
      case when v_read_org then left(o.name, 160) end as organization_name,
      l.organization_id is not null as has_organization,
      case when l.request_id ~ '^[a-zA-Z0-9_.:-]{1,100}$' then l.request_id end as request_id,
      (select count(*) from jsonb_object_keys(case when jsonb_typeof(l.changes) = 'object' then l.changes else '{}'::jsonb end)) as field_count
    from result_page p
    join public.audit_logs l on l.id = p.id
    left join public.organizations o on v_read_org and o.id = l.organization_id
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'rows', coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at desc, v.id desc) from visible v), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.platform_audit_read(jsonb) from public, anon, authenticated;
grant execute on function public.platform_audit_read(jsonb) to authenticated;
