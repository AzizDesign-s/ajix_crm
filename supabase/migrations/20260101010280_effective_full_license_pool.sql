-- Effective Full-only capacity, deliberately separate from optional reference terms and pricing.
create table private.subscription_full_capacity (
  subscription_id uuid primary key references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  capacity int not null check(capacity >= 0),
  is_current boolean not null default true,
  configured_by uuid not null,
  configured_at timestamptz not null default statement_timestamp()
);
alter table private.subscription_full_capacity enable row level security;
revoke all on private.subscription_full_capacity from public,anon,authenticated,service_role;

create function private.retire_full_capacity_on_contract_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.package_version_id is distinct from old.package_version_id then
    perform private.advance_organization_seat_generation(new.organization_id);
    update private.subscription_full_capacity set is_current=false where subscription_id=new.id and is_current;
  end if;
  return new;
end;
$$;
create trigger retire_full_capacity_on_contract_change after update of package_version_id on public.subscriptions
for each row execute function private.retire_full_capacity_on_contract_change();

create function private.workspace_effective_full_limit(p_org uuid) returns int
language sql stable security definer set search_path='' as $$
  select least(s.user_limit,p.capacity)
  from public.subscriptions s
  left join private.subscription_full_capacity p
    on p.subscription_id=s.id and p.package_version_id=s.package_version_id and p.is_current
  where s.organization_id=p_org and s.status in ('trialing','active','grace','suspended')
$$;
revoke all on function private.retire_full_capacity_on_contract_change(),private.workspace_effective_full_limit(uuid)
from public,anon,authenticated,service_role;

create function private.require_manage_full_capacity() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read')
  and private.has_platform_permission('subscriptions.manage'))
  or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
end;
$$;
revoke all on function private.require_manage_full_capacity() from public,anon,authenticated,service_role;

create function public.preview_subscription_full_capacity(p_subscription uuid,p_capacity int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  sub public.subscriptions%rowtype;
  current_pool int;
  projected_limit int;
  seat_state jsonb;
begin
 perform private.require_manage_full_capacity();
 if p_capacity is null or p_capacity<0 then raise exception 'Enter a nonnegative Full capacity.' using errcode='22023'; end if;
 select * into sub from public.subscriptions where id=p_subscription and status in ('trialing','active','grace','suspended');
 if not found then return null; end if;
 select p.capacity into current_pool from private.subscription_full_capacity p
   where p.subscription_id=sub.id and p.package_version_id=sub.package_version_id and p.is_current;
 projected_limit := least(sub.user_limit,p_capacity);
 seat_state := private.workspace_seat_summary(sub.organization_id);
 return jsonb_build_object('package_version_id',sub.package_version_id,'legacy_limit',sub.user_limit,
   'current_pool',current_pool,'current_limit',least(sub.user_limit,current_pool),'proposed_pool',p_capacity,
   'projected_limit',projected_limit,'current_active',seat_state->'active','current_reserved',seat_state->'reserved',
   'projected_over_limit',greatest(0,(seat_state->>'active')::bigint+(seat_state->>'reserved')::bigint-projected_limit));
end;
$$;

create function public.set_subscription_full_capacity(
 p_subscription uuid,p_package_version uuid,p_expected_pool int,p_capacity int
) returns text language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  sub public.subscriptions%rowtype;
  current_pool int;
begin
 perform private.require_manage_full_capacity();
 if p_package_version is null or p_capacity is null or p_capacity<0 or p_expected_pool<0 then
   raise exception 'Enter a valid Full capacity and package version.' using errcode='22023';
 end if;
 select organization_id into org from public.subscriptions where id=p_subscription;
 if not found then return 'unavailable'; end if;
 perform private.advance_organization_seat_generation(org);

 -- A simultaneous commercial update might already hold the subscription row while waiting for the
 -- organization guard. Return a retryable conflict rather than acquiring locks in reverse order.
 begin
   select * into sub from public.subscriptions where id=p_subscription and organization_id=org for share nowait;
 exception when lock_not_available then return 'conflict';
 end;
 if not found or sub.status not in ('trialing','active','grace','suspended') then return 'unavailable'; end if;
 if sub.package_version_id is distinct from p_package_version then return 'conflict'; end if;
 select p.capacity into current_pool from private.subscription_full_capacity p
   where p.subscription_id=sub.id and p.package_version_id=sub.package_version_id and p.is_current;
 if current_pool is distinct from p_expected_pool then return 'conflict'; end if;
 if current_pool=p_capacity then return 'unchanged'; end if;
 insert into private.subscription_full_capacity(subscription_id,package_version_id,capacity,configured_by)
 values (sub.id,sub.package_version_id,p_capacity,(select auth.uid()))
 on conflict (subscription_id) do update set package_version_id=excluded.package_version_id,capacity=excluded.capacity,
   is_current=true,configured_by=excluded.configured_by,configured_at=statement_timestamp();
 perform private.log_audit('platform',org,'subscription.full_capacity_configured','subscriptions',sub.id,null,
  jsonb_build_object('before',current_pool,'after',p_capacity,'effective_limit',least(sub.user_limit,p_capacity),'package_version_id',sub.package_version_id));
 return 'configured';
end;
$$;
revoke all on function public.preview_subscription_full_capacity(uuid,int),public.set_subscription_full_capacity(uuid,uuid,int,int)
from public,anon,authenticated,service_role;
grant execute on function public.preview_subscription_full_capacity(uuid,int),public.set_subscription_full_capacity(uuid,uuid,int,int)
to authenticated;

create or replace function private.assert_organization_seat_capacity(p_org uuid,p_skip uuid,p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare cap int; used bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 cap := private.workspace_effective_full_limit(p_org);
 if cap is null then return; end if;
 select (select count(*) from public.organization_memberships where organization_id=p_org and status='active') +
 (select count(distinct lower(i.email::text)) from public.invitations i
  where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.expires_at>clock_timestamp()
    and i.id is distinct from p_skip and lower(i.email::text) is distinct from p_email
    and not exists (select 1 from public.organization_memberships m join auth.users u on m.user_id=u.id
      where m.organization_id=p_org and m.status='active' and lower(u.email)=lower(i.email::text))) into used;
 if used>=cap then raise exception 'Seat limit reached (% of % users including reserved seats).',used,cap using errcode='P0001'; end if;
end;
$$;

create or replace function private.workspace_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  active_seats bigint;
  reserved_seats bigint;
  seat_limit int;
  plan_exists boolean;
begin
  if not exists(select 1 from public.organizations where id=p_org) then return null; end if;
  select exists(select 1 from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace','suspended')) into plan_exists;
  seat_limit := private.workspace_effective_full_limit(p_org);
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
