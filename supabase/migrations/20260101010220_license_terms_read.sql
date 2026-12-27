create function public.package_version_license_terms_read(p_version uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.has_platform_permission('packages.manage') or coalesce((select auth.jwt())->>'aal','')<>'aal2'
  then perform private.forbid(); end if;
  return (
    select jsonb_build_object('version',v.version,'currency',v.currency,'published',v.is_published,'terms',coalesce((
      select jsonb_agg(jsonb_build_object('license_key',p.license_key,'seat_capacity',p.seat_capacity,
        'monthly_price_minor',p.monthly_price_minor,'annual_price_minor',p.annual_price_minor) order by p.license_key)
      from private.package_version_license_terms p where p.package_version_id=v.id
    ),'[]'::jsonb))
    from public.package_versions v where v.id=p_version
  );
end;
$$;
revoke all on function public.package_version_license_terms_read(uuid) from public,anon,authenticated,service_role;
grant execute on function public.package_version_license_terms_read(uuid) to authenticated;
