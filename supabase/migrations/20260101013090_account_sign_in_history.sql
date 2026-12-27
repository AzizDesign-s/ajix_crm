-- The application server talks to the Auth provider, so the provider's own session rows describe that server.
-- This keeps the visitor's device label and address for their own history. It never grants or removes access.
create table private.account_sign_ins(
 session_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 signed_in_at timestamptz not null default now(),
 device text check(char_length(device) between 1 and 80),
 ip text check(char_length(ip) between 1 and 64),
 new_device boolean not null default false
);
create index account_sign_ins_user_idx on private.account_sign_ins(user_id,signed_in_at desc);
alter table private.account_sign_ins enable row level security;
revoke all on private.account_sign_ins from public,anon,authenticated,service_role;

create function public.record_my_sign_in(p_device text,p_ip text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); sid uuid; v_device text:=nullif(btrim(left(p_device,80)),''); v_ip text:=nullif(btrim(left(p_ip,64)),''); v_new boolean;
begin
 if actor is null then perform private.forbid(); end if;
 begin sid:=((select auth.jwt())->>'session_id')::uuid; exception when invalid_text_representation then sid:=null; end;
 if sid is null then return; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text,1));
 v_new:=v_device is not null and exists(select 1 from private.account_sign_ins s where s.user_id=actor)
  and not exists(select 1 from private.account_sign_ins s where s.user_id=actor and s.device=v_device);
 insert into private.account_sign_ins(session_id,user_id,device,ip,new_device) values(sid,actor,v_device,v_ip,v_new) on conflict do nothing;
 if not found then return; end if;
 delete from private.account_sign_ins s where s.user_id=actor and s.signed_in_at<now()-interval '180 days';
 if v_new then
  insert into public.notifications(organization_id,user_id,type,title,body,link)
   select m.organization_id,actor,'security.new_device','New sign-in from '||v_device,
    'If this was not you, sign the session out and change your password.','/app/security'
   from public.organization_memberships m where m.user_id=actor and m.status='active' and m.license_key='full';
 end if;
end; $$;

create function public.read_my_sign_ins()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null then perform private.forbid(); end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('at',s.signed_in_at,'device',s.device,'ip',s.ip,'new_device',s.new_device,
   'current',s.session_id::text is not distinct from (select auth.jwt())->>'session_id') order by s.signed_in_at desc,s.session_id),'[]'::jsonb)
  from (select * from private.account_sign_ins x where x.user_id=actor order by x.signed_in_at desc,x.session_id limit 50) s);
end; $$;

create or replace function public.read_my_account_sessions()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); current_session uuid;
begin
 if actor is null then perform private.forbid(); end if;
 begin current_session:=((select auth.jwt())->>'session_id')::uuid; exception when invalid_text_representation then return null; end;
 if current_session is null then return null; end if;
 return (select jsonb_build_object('sessions',coalesce(jsonb_agg(jsonb_build_object('id',s.id,'current',s.id=current_session,
   'created_at',s.created_at,'last_used_at',s.used_at,'verified',s.aal::text='aal2','device',i.device,'ip',i.ip)
   order by (s.id=current_session) desc,s.used_at desc nulls last,s.id),'[]'::jsonb))
  from (select x.id,x.created_at,x.aal,coalesce(x.refreshed_at at time zone 'UTC',x.created_at) used_at from auth.sessions x
   where x.user_id=actor and (x.not_after is null or x.not_after>now())
   order by (x.id=current_session) desc,coalesce(x.refreshed_at at time zone 'UTC',x.created_at) desc nulls last,x.id limit 25) s
  left join private.account_sign_ins i on i.session_id=s.id and i.user_id=actor);
exception when undefined_table or undefined_column then return null;
end; $$;
revoke all on function public.record_my_sign_in(text,text),public.read_my_sign_ins(),public.read_my_account_sessions() from public,anon,authenticated,service_role;
grant execute on function public.record_my_sign_in(text,text),public.read_my_sign_ins(),public.read_my_account_sessions() to authenticated;
