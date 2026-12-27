-- Match pooled admission accounting in license foundation; no invitation details cross this boundary.
create function private.workspace_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  active_seats bigint;
  reserved_seats bigint;
  seat_limit int;
  plan_exists boolean;
begin
  if not exists(select 1 from public.organizations where id=p_org) then return null; end if;
  select user_limit into seat_limit from public.subscriptions
    where organization_id=p_org and status in ('trialing','active','grace','suspended');
  plan_exists := found;
  select count(*) into active_seats from public.organization_memberships
    where organization_id=p_org and status='active';
  select count(distinct lower(i.email::text)) into reserved_seats from public.invitations i
    where i.organization_id=p_org and i.kind='organization' and i.status='pending'
      and i.expires_at > statement_timestamp()
      and not exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
        where m.organization_id=p_org and m.status='active' and lower(u.email)=lower(i.email::text));
  return jsonb_build_object(
    'active',active_seats,'reserved',reserved_seats,'limit',seat_limit,'has_subscription',plan_exists,
    'available',case when seat_limit is not null then greatest(0,seat_limit-active_seats-reserved_seats) end,
    'over_limit',case when seat_limit is not null then greatest(0,active_seats+reserved_seats-seat_limit) end);
end;
$$;
revoke all on function private.workspace_seat_summary(uuid) from public,anon,authenticated,service_role;

create function public.organization_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.crm_allowed(p_org,'settings','settings.manage',false) then perform private.forbid(); end if;
  return private.workspace_seat_summary(p_org);
end;
$$;
create function public.platform_workspace_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read'))
  then perform private.forbid(); end if;
  return private.workspace_seat_summary(p_org);
end;
$$;
revoke all on function public.organization_seat_summary(uuid),public.platform_workspace_seat_summary(uuid) from public,anon,authenticated,service_role;
grant execute on function public.organization_seat_summary(uuid),public.platform_workspace_seat_summary(uuid) to authenticated;
