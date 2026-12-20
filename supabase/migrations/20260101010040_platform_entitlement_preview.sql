create function public.preview_platform_module_entitlement(p_org uuid,p_module text,p_override text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  available boolean;
  included boolean;
  projected boolean;
  current_override text;
  activation boolean;
begin
  if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('modules.read')
    and private.has_platform_permission('modules.manage') and private.has_platform_permission('subscriptions.read')) then
    perform private.forbid();
  end if;
  if p_override is null or p_override not in ('grant','revoke','clear') then return null; end if;
  if not exists(select 1 from public.organizations o where o.id=p_org) then return null; end if;
  select m.is_available into available from public.modules m where m.key=p_module and m.category <> 'system';
  if not found then return null; end if;
  select e.grant_type into current_override from public.organization_module_entitlements e
    where e.organization_id=p_org and e.module_key=p_module and (e.expires_at is null or e.expires_at>now());
  select a.is_active into activation from public.organization_module_activations a
    where a.organization_id=p_org and a.module_key=p_module;
  select exists(select 1 from public.subscriptions s join public.package_version_modules v on v.package_version_id=s.package_version_id
    where s.organization_id=p_org and s.status in ('trialing','active','grace','expired') and v.module_key=p_module and v.inclusion='included') into included;
  projected := available and p_override <> 'revoke' and (p_override='grant' or included);
  return jsonb_build_object(
    'before',private.module_entitled(p_org,p_module),'after',projected,'available',available,
    'included',included,'current_override',current_override,'activation',activation,
    'prerequisites_missing',coalesce((
      select jsonb_agg(jsonb_build_object('name',m.name,'name_ar',m.name_ar) order by m.key)
      from public.module_dependencies d join public.modules m on m.key=d.depends_on
      where d.module_key=p_module and not private.module_enabled(p_org,d.depends_on)
    ),'[]'::jsonb)
  );
end;
$$;
revoke all on function public.preview_platform_module_entitlement(uuid,text,text) from public,anon,authenticated;
grant execute on function public.preview_platform_module_entitlement(uuid,text,text) to authenticated;
