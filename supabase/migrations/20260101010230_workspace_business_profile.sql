-- Business/legal details are intentionally outside broadly readable organizations.
-- Existing company display name, address, country, tax registration and website
-- are not copied. Billing address is the distinct address for invoices.
create table private.workspace_business_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  details jsonb not null default '{}',
  constraint workspace_business_profile_object check (jsonb_typeof(details) = 'object')
);
alter table private.workspace_business_profiles enable row level security;
revoke all on private.workspace_business_profiles from public, anon, authenticated;

create function public.read_workspace_business_profile(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.crm_allowed(p_org, 'settings', 'settings.manage', false) then perform private.forbid(); end if;
  return coalesce((select b.details from private.workspace_business_profiles b where b.organization_id = p_org), '{}');
end;
$$;

create function public.save_workspace_business_profile(p_org uuid, p_details jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text;
  v_value text;
  v_limit int;
  v_old jsonb;
  v_new jsonb := '{}'::jsonb;
  v_changed jsonb;
begin
  if not private.crm_allowed(p_org, 'settings', 'settings.manage', true) then perform private.forbid(); end if;
  if jsonb_typeof(p_details) is distinct from 'object' or length(p_details::text) > 2200 then
    raise exception 'Invalid business profile' using errcode = '22023';
  end if;
  for v_key, v_value in select key, value from jsonb_each_text(p_details) loop
    v_limit := case v_key when 'legal_name' then 160 when 'business_type' then 100
      when 'company_size' then 16 when 'trade_license_number' then 80 when 'billing_address' then 300 end;
    if v_limit is null or jsonb_typeof(p_details -> v_key) not in ('string','null') or length(v_value) > v_limit then
      raise exception 'Invalid business profile field' using errcode = '22023';
    end if;
    v_value := nullif(btrim(v_value), '');
    if v_key = 'company_size' and v_value is not null and v_value not in ('1-10','11-50','51-200','201-500','501+') then
      raise exception 'Invalid company size' using errcode = '22023';
    end if;
    if v_value is not null then v_new := v_new || jsonb_build_object(v_key, v_value); end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 0));
  if not private.crm_allowed(p_org, 'settings', 'settings.manage', true) then perform private.forbid(); end if;
  select b.details into v_old from private.workspace_business_profiles b where b.organization_id = p_org for update;
  v_old := coalesce(v_old, '{}');
  if v_old = v_new then return; end if;
  select jsonb_agg(k order by k) into v_changed
  from (select jsonb_object_keys(v_old) as k union select jsonb_object_keys(v_new) as k) keys
  where (v_old -> k) is distinct from (v_new -> k);
  insert into private.workspace_business_profiles(organization_id, details) values (p_org, v_new)
    on conflict (organization_id) do update set details = excluded.details;
  perform private.log_audit('organization', p_org, 'workspace.business_profile.updated',
    'workspace_business_profile', p_org, 'Business profile updated', jsonb_build_object('fields', v_changed));
end;
$$;

revoke all on function public.read_workspace_business_profile(uuid),
  public.save_workspace_business_profile(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.read_workspace_business_profile(uuid),
  public.save_workspace_business_profile(uuid,jsonb) to authenticated;
