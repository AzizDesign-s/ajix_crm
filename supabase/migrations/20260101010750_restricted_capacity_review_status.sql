-- Read-only consolidated commercial review; never changes runtime or membership.
create function public.read_restricted_capacity_review_status(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare capacity jsonb; launch jsonb; runtime boolean;
begin
 perform private.require_restricted_capacity_review();
 capacity:=public.review_restricted_license_capacity(p_org,p_subscription);
 launch:=public.read_restricted_license_launch_review(p_org,p_subscription);
 if capacity is null or launch is null then return null; end if;
 select enabled into runtime from private.restricted_license_runtime where singleton;
 if not found then return null; end if;
 return jsonb_build_object('capacity',capacity,'launch',launch,'runtime_enabled',runtime);
end;
$$;
revoke all on function public.read_restricted_capacity_review_status(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_restricted_capacity_review_status(uuid,uuid) to authenticated;
