-- Keep the draft delete path atomic and do not grant direct table DELETE.
create or replace function public.delete_unused_package(p_package_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('packages.manage') then
    raise exception 'Permission denied' using errcode = '42501';
  end if;
  perform 1 from public.packages where id = p_package_id for update;
  if not found then
    raise exception 'Package no longer exists';
  end if;
  perform 1 from public.package_versions where package_id = p_package_id order by id for update;
  if exists (
    select 1 from public.package_versions v
    where v.package_id = p_package_id
      and (v.is_published or exists (select 1 from public.subscriptions s where s.package_version_id = v.id))
  ) then
    raise exception 'Only unused, never-published packages can be deleted';
  end if;
  delete from public.packages where id = p_package_id;
  return true;
end
$$;

revoke execute on function public.delete_unused_package(uuid) from public, anon;
grant execute on function public.delete_unused_package(uuid) to authenticated;
