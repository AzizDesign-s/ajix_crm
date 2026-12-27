-- Effective module access must fail closed when an activation outlives its
-- commercial entitlement or any transitive prerequisite. Do not mutate saved
-- activations or business records on a downgrade; they can resume once the
-- entitled prerequisite is restored. The module registry currently has 18
-- modules; reject any cycle or unexpectedly deep path instead of recursing.
create or replace function private.module_enabled(p_org uuid,p_module text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  with recursive required(key,path,cycle) as (
    select p_module,array[p_module]::text[],false
    union all
    select d.depends_on,r.path || d.depends_on,d.depends_on=any(r.path)
    from required r
    join public.modules m on m.key=r.key and m.category<>'system'
    join public.module_dependencies d on d.module_key=r.key
    where not r.cycle and cardinality(r.path)<24
  )
  select p_module is not null and not exists(
    select 1 from required r
    where r.cycle
       or not private.module_entitled(p_org,r.key)
       or not (
         exists(select 1 from public.modules m where m.key=r.key and m.category='system')
         or exists(select 1 from public.organization_module_activations a
           where a.organization_id=p_org and a.module_key=r.key and a.is_active)
       )
       or (cardinality(r.path)>=24 and exists(
         select 1 from public.module_dependencies d where d.module_key=r.key
       ))
  )
$$;
-- Keep the historical access policy of this helper; its public callers must
-- still authenticate, resolve the tenant and enforce action/record permissions.
