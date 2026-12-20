create function public.platform_module_entitlement_history(p_org uuid)
returns table (id uuid, module_key text, name text, name_ar text, action text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('modules.read')) then
    perform private.forbid();
  end if;
  return query
    select h.id,h.module_key,m.name,m.name_ar,h.action,h.created_at
    from public.module_activation_history h
    join public.modules m on m.key = h.module_key
    where h.organization_id = p_org
    order by h.created_at desc,h.id desc
    limit 25;
end;
$$;
revoke execute on function public.platform_module_entitlement_history(uuid) from public, anon;
grant execute on function public.platform_module_entitlement_history(uuid) to authenticated;
