-- Optional reference terms only. These do not activate license classes, reserve per-class capacity,
-- modify current scalar contracts, calculate invoices, or run on provisioning automatically.
create table private.package_version_license_terms (
  package_version_id uuid not null references public.package_versions(id) on delete cascade,
  license_key text not null check(license_key in ('full','lite','billing')),
  seat_capacity integer check(seat_capacity >= 0),
  monthly_price_minor bigint check(monthly_price_minor between 0 and 99999999999999),
  annual_price_minor bigint check(annual_price_minor between 0 and 99999999999999),
  primary key (package_version_id,license_key),
  check (seat_capacity is not null or monthly_price_minor is not null or annual_price_minor is not null)
);

create table private.subscription_license_term_snapshots (
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  package_version_id uuid not null references public.package_versions(id),
  currency char(3) not null,
  terms jsonb not null check (jsonb_typeof(terms)='array' and jsonb_array_length(terms) between 1 and 3),
  snapshotted_by uuid not null,
  snapshotted_at timestamptz not null default statement_timestamp(),
  primary key (subscription_id,package_version_id)
);
alter table private.package_version_license_terms enable row level security;
alter table private.subscription_license_term_snapshots enable row level security;
revoke all on private.package_version_license_terms,private.subscription_license_term_snapshots from public,anon,authenticated,service_role;

create function public.set_package_version_license_term(
  p_version uuid,p_license text,p_capacity integer,p_monthly_minor bigint,p_annual_minor bigint
) returns void language plpgsql security definer set search_path='' as $$
declare published boolean;
begin
  if not private.has_platform_permission('packages.manage')
    or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;
  if p_license is null or p_license not in ('full','lite','billing')
    or p_capacity<0 or p_monthly_minor not between 0 and 99999999999999
    or p_annual_minor not between 0 and 99999999999999 then
    raise exception 'Invalid license term.' using errcode='22023';
  end if;

  -- Publication writes this version row; a racing or stale draft mutation cannot edit published terms.
  select is_published into published from public.package_versions where id=p_version for update;
  if not found or published then
    raise exception 'License terms can only be configured on a draft package version.' using errcode='22023';
  end if;
  if p_capacity is null and p_monthly_minor is null and p_annual_minor is null then
    delete from private.package_version_license_terms where package_version_id=p_version and license_key=p_license;
  else
    insert into private.package_version_license_terms(package_version_id,license_key,seat_capacity,monthly_price_minor,annual_price_minor)
    values (p_version,p_license,p_capacity,p_monthly_minor,p_annual_minor)
    on conflict (package_version_id,license_key) do update set
      seat_capacity=excluded.seat_capacity,monthly_price_minor=excluded.monthly_price_minor,annual_price_minor=excluded.annual_price_minor;
  end if;

  perform private.log_audit('platform',null,'package.license_term_configured','package_versions',p_version,null,jsonb_build_object('license_key',p_license));
end;
$$;

create function public.capture_subscription_license_terms(p_subscription uuid) returns text
language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  sub public.subscriptions%rowtype;
  currency_code char(3);
  source_terms jsonb;
begin
  if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read')
    and private.has_platform_permission('subscriptions.manage'))
    or coalesce((select auth.jwt())->>'aal','')<>'aal2' then perform private.forbid(); end if;

  select organization_id into org from public.subscriptions where id=p_subscription;
  if not found then return 'unavailable'; end if;

  perform pg_advisory_xact_lock(hashtextextended(org::text,0));
  -- Capacity mutations can already hold the subscription row then wait for the organization
  -- lock. Fail fast instead of attempting a deadlocking reverse lock acquisition.
  select * into sub from public.subscriptions where id=p_subscription and organization_id=org for share nowait;
  if not found or sub.status not in ('trialing','active','grace','suspended') then return 'unavailable'; end if;
  select v.currency into currency_code from public.package_versions v where v.id=sub.package_version_id and v.is_published;
  if not found or currency_code is distinct from sub.currency then return 'unavailable'; end if;
  select jsonb_agg(jsonb_build_object('license_key',p.license_key,'seat_capacity',p.seat_capacity,
      'monthly_price_minor',p.monthly_price_minor,'annual_price_minor',p.annual_price_minor) order by p.license_key)
  into source_terms from private.package_version_license_terms p where p.package_version_id=sub.package_version_id;
  if source_terms is null then return 'no_terms'; end if;

  insert into private.subscription_license_term_snapshots(subscription_id,package_version_id,currency,terms,snapshotted_by)
  values (sub.id,sub.package_version_id,currency_code,source_terms,(select auth.uid())) on conflict do nothing;
  if not found then return 'already_captured'; end if;
  perform private.log_audit('platform',org,'subscription.license_terms_captured','subscriptions',sub.id,null,
    jsonb_build_object('package_version_id',sub.package_version_id,'mode','reference_only'));
  return 'captured';
end;
$$;
revoke all on function public.set_package_version_license_term(uuid,text,integer,bigint,bigint),
  public.capture_subscription_license_terms(uuid) from public,anon,authenticated,service_role;
grant execute on function public.set_package_version_license_term(uuid,text,integer,bigint,bigint),
  public.capture_subscription_license_terms(uuid) to authenticated;
