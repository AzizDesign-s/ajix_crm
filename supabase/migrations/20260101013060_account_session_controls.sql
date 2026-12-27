-- Own session list and single-session sign-out, plus administrator account support for one employee.
-- Access tokens already issued stay valid until they expire; ending a session stops it being renewed.
create function public.read_my_account_sessions()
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
exception when undefined_table or undefined_column or insufficient_privilege then return null;
end; $$;

create function public.end_my_account_session(p_session uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or p_session is null or p_session::text is not distinct from (select auth.jwt())->>'session_id' then perform private.forbid(); end if;
 -- Same rule as signing out other sessions: enrolled accounts prove their second factor first.
 if coalesce((select auth.jwt())->>'aal','')<>'aal2'
  and exists(select 1 from auth.mfa_factors f where f.user_id=actor and f.status='verified') then perform private.forbid(); end if;
 delete from auth.sessions s where s.id=p_session and s.user_id=actor;
 return found;
end; $$;

create function private.workspace_account_support_target(p_org uuid,p_member uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 perform private.workspace_restricted_inviter_proof(p_org,true);
 select m.user_id into target from public.organization_memberships m
  where m.organization_id=p_org and m.id=p_member and m.status='active' and m.user_id<>(select auth.uid()) for share;
 if not found then perform private.forbid(); end if;
 return target;
end; $$;

-- True when the account is used outside this workspace, so this workspace may not end its sessions.
create function private.account_used_elsewhere(p_org uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.organization_memberships m where m.user_id=p_user and m.organization_id<>p_org and m.status='active')
  or exists(select 1 from public.platform_users p where p.user_id=p_user and p.status='active')
$$;

create function public.workspace_employee_account_status(p_org uuid,p_member uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=private.workspace_account_support_target(p_org,p_member); elsewhere boolean;
begin
 elsewhere:=private.account_used_elsewhere(p_org,target);
 -- Sign-in times of a shared account would reveal activity in another workspace.
 return jsonb_build_object('shared',elsewhere,
  'last_sign_in_at',case when not elsewhere then (select u.last_sign_in_at from auth.users u where u.id=target) end,
  'sessions',case when not elsewhere then (select count(*) from auth.sessions s where s.user_id=target and (s.not_after is null or s.not_after>now())) end);
exception when undefined_table or undefined_column then return null;
end; $$;

create function public.workspace_end_employee_sessions(p_org uuid,p_member uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=private.workspace_account_support_target(p_org,p_member); ended integer;
begin
 if private.account_used_elsewhere(p_org,target) then return jsonb_build_object('status','shared'); end if;
 delete from auth.sessions s where s.user_id=target;
 get diagnostics ended=row_count;
 perform private.log_audit('organization',p_org,'employee.sessions_ended','organization_memberships',p_member,null,jsonb_build_object('count',ended));
 return jsonb_build_object('status','ended','count',ended);
end; $$;

-- Returns only the delivery address, for the server to request the Auth provider's reset email.
create function public.workspace_employee_reset_recipient(p_org uuid,p_member uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=private.workspace_account_support_target(p_org,p_member); result jsonb;
begin
 select jsonb_build_object('email',u.email,'locale',case when p.locale='ar' then 'ar' else 'en' end) into result
  from auth.users u left join public.profiles p on p.id=u.id where u.id=target and u.email is not null;
 if result is null then perform private.forbid(); end if;
 perform private.log_audit('organization',p_org,'employee.password_reset_requested','organization_memberships',p_member,null,null);
 return result;
end; $$;
revoke all on function public.read_my_account_sessions(),public.end_my_account_session(uuid),
 private.workspace_account_support_target(uuid,uuid),private.account_used_elsewhere(uuid,uuid),
 public.workspace_employee_account_status(uuid,uuid),public.workspace_end_employee_sessions(uuid,uuid),
 public.workspace_employee_reset_recipient(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_my_account_sessions(),public.end_my_account_session(uuid),
 public.workspace_employee_account_status(uuid,uuid),public.workspace_end_employee_sessions(uuid,uuid),
 public.workspace_employee_reset_recipient(uuid,uuid) to authenticated;
