-- Which colleagues in the caller's own workspace directory have a profile photo.
-- Paths stay private; the photo itself is served by an authenticated route.
create function public.workspace_member_photos(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if (select auth.uid()) is null or private.is_org_member(p_org) is not true then perform private.forbid(); end if;
 if to_regclass('storage.objects') is null then return '[]'::jsonb; end if;
 execute $q$select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'version',x.version) order by x.user_id),'[]'::jsonb)
  from (select m.user_id,floor(extract(epoch from coalesce(o.updated_at,o.created_at)))::bigint version
   from public.organization_memberships m join storage.objects o on o.bucket_id='workspace-profile-photos' and o.name=m.user_id::text||'/avatar.webp'
   where m.organization_id=$1 and m.status='active' order by m.user_id limit 1000) x$q$ into result using p_org;
 return result;
exception when undefined_table or undefined_column or insufficient_privilege then return '[]'::jsonb;
end; $$;
revoke all on function public.workspace_member_photos(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_member_photos(uuid) to authenticated;
