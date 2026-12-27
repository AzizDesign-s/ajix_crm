-- Read-only reference comparison, constrained by the existing inquiry offer list.
-- Never expose unpublished/custom alternative packages, notes, or feature-limit JSON.
create function public.workspace_package_offer_comparison(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare allowed jsonb; current_reference jsonb; offers jsonb;
begin
  allowed:=public.read_workspace_package_change(p_org,null);
  if allowed is null then return null; end if;
  select jsonb_build_object('id',v.id,'name',p.name,'version',v.version,'currency',btrim(v.currency),
    'monthly_price',v.monthly_price::text,'annual_price',v.annual_price::text,'user_limit',v.user_limit,
    'storage_limit_mb',v.storage_limit_mb,'trial_days',v.trial_days,
    'modules',coalesce((select jsonb_agg(jsonb_build_object('key',m.module_key,'inclusion',m.inclusion) order by m.module_key)
      from public.package_version_modules m where m.package_version_id=v.id),'[]'::jsonb)) into current_reference
    from public.package_versions v join public.packages p on p.id=v.package_id
    where v.id=(allowed->>'source')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',p.name,'version',v.version,'currency',btrim(v.currency),
    'monthly_price',v.monthly_price::text,'annual_price',v.annual_price::text,'user_limit',v.user_limit,
    'storage_limit_mb',v.storage_limit_mb,'trial_days',v.trial_days,
    'modules',coalesce((select jsonb_agg(jsonb_build_object('key',m.module_key,'inclusion',m.inclusion) order by m.module_key)
      from public.package_version_modules m where m.package_version_id=v.id),'[]'::jsonb)) order by p.name,v.id),'[]'::jsonb) into offers
    from jsonb_array_elements(allowed->'offers') a
    join public.package_versions v on v.id=(a->>'id')::uuid
    join public.packages p on p.id=v.package_id and p.current_version_id=v.id
    where p.is_available and p.tier in ('starter','professional','enterprise') and v.is_published;
  return jsonb_build_object('current',current_reference,'offers',offers);
end; $$;
revoke all on function public.workspace_package_offer_comparison(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_package_offer_comparison(uuid) to authenticated;
