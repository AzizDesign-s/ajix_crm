-- Explicit per-subscription restricted seat preparation; does not activate a license
-- or modify contracted invoice amounts. Values come from immutable published package terms.
create table private.subscription_restricted_capacity (
 subscription_id uuid not null references public.subscriptions(id) on delete cascade,
 package_version_id uuid not null references public.package_versions(id),
 license_key text not null check(license_key in ('lite','billing')),
 quantity int not null check(quantity>=0 and quantity<=100000),
 configured_by uuid not null,
 configured_at timestamptz not null default now(),
 primary key(subscription_id,package_version_id,license_key),
 check(license_key<>'billing' or quantity<=1)
);
alter table private.subscription_restricted_capacity enable row level security;
revoke all on private.subscription_restricted_capacity from public,anon,authenticated,service_role;

create function public.prepare_restricted_license_capacity(p_subscription uuid,p_version uuid,p_license text,p_expected int,p_quantity int,p_confirm boolean)
returns text language plpgsql security definer set search_path='' as $$
declare v_org uuid; s public.subscriptions%rowtype; v_current int;
begin
 perform private.require_manage_full_capacity();
 if p_confirm is not true or p_license is null or p_license not in ('lite','billing') or p_quantity is null or p_quantity<0 or p_quantity>100000
  or (p_license='billing' and p_quantity>1) or p_expected<0 or p_version is null then perform private.fail('Invalid restricted capacity preparation.'); end if;
 select organization_id into v_org from public.subscriptions where id=p_subscription;
 if not found then return 'unavailable'; end if;
 perform private.advance_organization_seat_generation(v_org);
 begin
  select * into s from public.subscriptions where id=p_subscription and organization_id=v_org and status in ('trialing','active','grace','suspended') for share nowait;
 exception when lock_not_available then return 'conflict'; end;
 if not found then return 'unavailable'; end if;
 if s.package_version_id is distinct from p_version then return 'conflict'; end if;
 if not exists(select 1 from private.package_version_license_terms t join public.package_versions v on v.id=t.package_version_id
  where t.package_version_id=p_version and t.license_key=p_license and v.is_published and v.currency=s.currency)
 then return 'no_terms'; end if;
 select quantity into v_current from private.subscription_restricted_capacity where subscription_id=s.id and package_version_id=p_version and license_key=p_license;
 if v_current is distinct from p_expected then return 'conflict'; end if;
 if v_current=p_quantity then return 'unchanged'; end if;
 insert into private.subscription_restricted_capacity(subscription_id,package_version_id,license_key,quantity,configured_by)
 values(s.id,p_version,p_license,p_quantity,(select auth.uid())) on conflict(subscription_id,package_version_id,license_key)
 do update set quantity=excluded.quantity,configured_by=excluded.configured_by,configured_at=now();
 perform private.log_audit('platform',v_org,'subscription.restricted_capacity_prepared','subscriptions',s.id,null,jsonb_build_object('license_key',p_license,'quantity',p_quantity,'version',p_version,'activation','disabled'));
 return 'prepared';
end; $$;

create function public.read_restricted_license_preparation(p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; v_data jsonb;
begin
 perform private.require_manage_full_capacity();
 select * into s from public.subscriptions where id=p_subscription and status in ('trialing','active','grace','suspended');
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('license_key',t.license_key,'prepared_quantity',c.quantity,'monthly_price_minor',t.monthly_price_minor,'annual_price_minor',t.annual_price_minor,'activation','disabled') order by t.license_key),'[]'::jsonb)
 into v_data from private.package_version_license_terms t left join private.subscription_restricted_capacity c
 on c.subscription_id=s.id and c.package_version_id=t.package_version_id and c.license_key=t.license_key
 where t.package_version_id=s.package_version_id and t.license_key in ('lite','billing');
 return jsonb_build_object('package_version_id',s.package_version_id,'currency',s.currency,'terms',v_data,'activation','disabled');
end; $$;
revoke all on function public.prepare_restricted_license_capacity(uuid,uuid,text,int,int,boolean),public.read_restricted_license_preparation(uuid) from public,anon,authenticated,service_role;
grant execute on function public.prepare_restricted_license_capacity(uuid,uuid,text,int,int,boolean),public.read_restricted_license_preparation(uuid) to authenticated;
