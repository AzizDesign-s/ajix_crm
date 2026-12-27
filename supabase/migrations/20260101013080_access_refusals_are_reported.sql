-- A refused caller must receive the permission error, not an empty result from the storage fallback.
create or replace function public.workspace_member_photos(p_org uuid)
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
exception when undefined_table or undefined_column then return '[]'::jsonb;
end; $$;
create or replace function public.read_my_account_sessions()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); current_session uuid;
begin
 if actor is null then perform private.forbid(); end if;
 begin current_session:=((select auth.jwt())->>'session_id')::uuid; exception when invalid_text_representation then return null; end;
 if current_session is null then return null; end if;
 return (select jsonb_build_object('sessions',coalesce(jsonb_agg(jsonb_build_object('id',s.id,'current',s.id=current_session,
   'created_at',s.created_at,'last_used_at',coalesce(s.refreshed_at at time zone 'UTC',s.created_at),
   'verified',s.aal::text='aal2','agent',left(s.user_agent,300),'ip',host(s.ip))
   order by (s.id=current_session) desc,coalesce(s.refreshed_at at time zone 'UTC',s.created_at) desc nulls last,s.id),'[]'::jsonb))
  from (select * from auth.sessions x where x.user_id=actor and (x.not_after is null or x.not_after>now())
   order by (x.id=current_session) desc,coalesce(x.refreshed_at at time zone 'UTC',x.created_at) desc nulls last,x.id limit 25) s);
exception when undefined_table or undefined_column then return null;
end; $$;
