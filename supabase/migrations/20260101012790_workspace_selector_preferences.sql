-- Private account-level full-workspace selector preferences; only current eligible memberships are returned.
create table private.workspace_selector_preferences(
 user_id uuid primary key references auth.users(id) on delete cascade,
 default_org uuid references public.organizations(id) on delete set null,
 recent_orgs uuid[] not null default '{}'::uuid[] check(cardinality(recent_orgs)<=5),
 updated_at timestamptz not null default now()
);
alter table private.workspace_selector_preferences enable row level security;
revoke all on private.workspace_selector_preferences from public,anon,authenticated,service_role;
create function public.workspace_selector_preference(p_operation text,p_org uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); chosen uuid; recent uuid[];
begin
 if actor is null then perform private.forbid(); end if;
 if p_operation is null or p_operation not in ('read','default','visit') or (p_operation='read' and p_org is not null) or (p_operation='visit' and p_org is null) then raise exception 'Invalid selector preference operation' using errcode='22023'; end if;
 if p_org is not null and (private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true) then perform private.forbid(); end if;
 if p_operation<>'read' then
   insert into private.workspace_selector_preferences(user_id) values(actor) on conflict(user_id) do nothing;
   select default_org,recent_orgs into chosen,recent from private.workspace_selector_preferences where user_id=actor for update;
   if p_operation='default' then chosen:=p_org;
   else select array_agg(id order by pos) into recent from (select x.id,x.pos from unnest(array[p_org]||array_remove(coalesce(recent,'{}'::uuid[]),p_org)) with ordinality x(id,pos) order by x.pos limit 5) s;
   end if;
   update private.workspace_selector_preferences set default_org=chosen,recent_orgs=coalesce(recent,'{}'::uuid[]),updated_at=statement_timestamp() where user_id=actor;
 else
   select default_org,recent_orgs into chosen,recent from private.workspace_selector_preferences where user_id=actor;
 end if;
 if chosen is not null and (private.has_full_workspace_membership(chosen) is not true or private.org_can_read(chosen) is not true) then chosen:=null; end if;
 select coalesce(array_agg(x.id order by x.pos),'{}'::uuid[]) into recent from unnest(coalesce(recent,'{}'::uuid[])) with ordinality x(id,pos)
 where private.has_full_workspace_membership(x.id) is true and private.org_can_read(x.id) is true;
 return jsonb_build_object('default_org',chosen,'recent',to_jsonb(recent));
end; $$;
revoke all on function public.workspace_selector_preference(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_selector_preference(text,uuid) to authenticated;
