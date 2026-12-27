-- Scoped operational history from the real grant rows; never expose raw reasons, actors or ticket records.
create index support_access_grants_org_history on public.support_access_grants(organization_id,created_at desc,id);

create function public.workspace_support_access_history(p_org uuid,p_status text default null,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or not private.is_org_member(p_org)
    or not (private.crm_allowed(p_org,'settings','settings.manage',false)
      or private.crm_allowed(p_org,'settings','audit.read',false)) then perform private.forbid(); end if;
  if p_status is not null and p_status not in ('pending','approved','denied','expired','revoked')
    or p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid support history filter' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(to_jsonb(v) order by v.requested_at desc,v.id) from (
    select g.id,g.created_at as requested_at,g.decided_at,g.starts_at,g.expires_at,g.revoked_at,
      g.duration_hours,s.status,
      coalesce((select jsonb_agg(to_jsonb(q) order by q.key) from (
        select distinct m.key,m.name,m.name_ar from unnest(g.module_scope) x(key) join public.modules m on m.key=x.key
        order by m.key limit 30
      ) q),'[]'::jsonb) as modules,
      exists(select 1 from unnest(g.module_scope) x(key)
        where not exists(select 1 from public.modules m where m.key=x.key))
        or (select count(distinct x.key) from unnest(g.module_scope) x(key))>30 as incomplete_scope
    from public.support_access_grants g
    cross join lateral (select case when g.status='approved' and g.expires_at<=statement_timestamp()
      then 'expired' else g.status end as status) s
    where g.organization_id=p_org and (p_status is null or s.status=p_status)
    order by g.created_at desc,g.id limit 31 offset (p_page-1)*30
  ) v),'[]'::jsonb);
end;
$$;
revoke all on function public.workspace_support_access_history(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_support_access_history(uuid,text,integer) to authenticated;
