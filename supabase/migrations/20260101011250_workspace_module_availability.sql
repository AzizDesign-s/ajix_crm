-- Read only, organization settings permission; commercial entitlement and stored
-- activation are different, including when a plan change revokes eligibility.
create function public.workspace_module_availability(p_org uuid)
returns table (
  key text, name text, name_ar text, description text, category text,
  available boolean, entitled boolean, configured boolean, enabled boolean,
  missing text[], dependents text[]
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.crm_allowed(p_org,'settings','settings.manage',false) is not true then
    perform private.forbid();
  end if;
  return query
    select m.key,m.name,m.name_ar,m.description,m.category::text,m.is_available,
      private.module_entitled(p_org,m.key),coalesce(a.is_active,false),
      private.module_enabled(p_org,m.key),
      array(select d.depends_on from public.module_dependencies d
        join public.modules req on req.key=d.depends_on
        where d.module_key=m.key and req.category <> 'system'
          and not private.module_enabled(p_org,d.depends_on) order by d.depends_on),
      array(select d.module_key from public.module_dependencies d
        join public.organization_module_activations child on child.organization_id=p_org
          and child.module_key=d.module_key and child.is_active
        where d.depends_on=m.key order by d.module_key)
    from public.modules m left join public.organization_module_activations a
      on a.organization_id=p_org and a.module_key=m.key
    where m.category <> 'system' order by m.sort_order,m.key;
end;
$$;
revoke all on function public.workspace_module_availability(uuid) from public,anon,authenticated;
grant execute on function public.workspace_module_availability(uuid) to authenticated;
