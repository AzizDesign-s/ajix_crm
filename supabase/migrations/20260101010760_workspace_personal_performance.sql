-- Own-record metrics only; never aggregate a tenant or team total.
create function public.workspace_personal_performance(p_org uuid,p_days int)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role uuid;
  v_super boolean;
  v_tz text;
  v_currency text;
  v_end timestamptz := statement_timestamp();
  v_start timestamptz;
  v_leads bigint;
  v_won bigint;
  v_completed bigint;
  v_value numeric;
  v_other bigint;
begin
  if v_actor is null or not private.org_can_read(p_org) then perform private.forbid(); end if;
  if p_days is null or p_days not in (7,30,90) then raise exception 'Unsupported performance period' using errcode='22023'; end if;
  select r.id,r.is_superuser,o.timezone,btrim(o.currency) into v_role,v_super,v_tz,v_currency
  from public.organization_memberships m
  join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  join public.organizations o on o.id=m.organization_id
  where m.user_id=v_actor and m.organization_id=p_org and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  if not (private.crm_allowed(p_org,'leads','leads.read',false)
    or private.crm_allowed(p_org,'deals','deals.read',false)
    or private.crm_allowed(p_org,'activities','activities.read',false)) then perform private.forbid(); end if;
  v_start := (((v_end at time zone v_tz)::date - (p_days-1))::timestamp at time zone v_tz);
  if private.crm_can(p_org,'leads','leads.read',v_actor,false) and (v_super or not exists (
    select 1 from public.field_permissions where organization_id=p_org and role_id=v_role and entity='lead'
      and access='hidden' and field in ('owner_id','created_at')
  )) then
    select count(*) into v_leads from public.leads
    where organization_id=p_org and owner_id=v_actor and deleted_at is null and created_at>=v_start and created_at<v_end;
  end if;
  if private.crm_can(p_org,'deals','deals.read',v_actor,false) and (v_super or not exists (
    select 1 from public.field_permissions where organization_id=p_org and role_id=v_role and entity='deal'
      and access='hidden' and field in ('owner_id','status','won_at')
  )) then
    select count(*) into v_won from public.deals where organization_id=p_org and owner_id=v_actor and deleted_at is null
      and status='won' and won_at>=v_start and won_at<v_end;
    if v_super or not exists (
      select 1 from public.field_permissions where organization_id=p_org and role_id=v_role and entity='deal'
        and access='hidden' and field in ('value','currency')
    ) then
      select coalesce(sum(value) filter (where currency=v_currency),0),count(*) filter (where currency<>v_currency)
        into v_value,v_other from public.deals where organization_id=p_org and owner_id=v_actor and deleted_at is null
        and status='won' and won_at>=v_start and won_at<v_end;
    end if;
  end if;
  if private.crm_can(p_org,'activities','activities.read',v_actor,false) and (v_super or not exists (
    select 1 from public.field_permissions where organization_id=p_org and role_id=v_role and entity='activity'
      and access='hidden' and field in ('owner_id','completed_at','status','type')
  )) then
    select count(*) into v_completed from public.activities where organization_id=p_org and owner_id=v_actor
      and deleted_at is null and type='task' and status='completed' and completed_at>=v_start and completed_at<v_end;
  end if;
  return jsonb_build_object('from',v_start,'through',v_end,'timezone',v_tz,'currency',v_currency,
    'leads',v_leads,'won',v_won,'completed',v_completed,'won_value',v_value::text,'other_currency_won',v_other);
end;
$$;
revoke all on function public.workspace_personal_performance(uuid,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_personal_performance(uuid,int) to authenticated;

create function public.workspace_personal_performance_available(p_org uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select private.org_can_read(p_org)
    and exists (
      select 1 from public.organization_memberships m where m.organization_id=p_org
        and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
    )
    and (private.crm_allowed(p_org,'leads','leads.read',false)
      or private.crm_allowed(p_org,'deals','deals.read',false)
      or private.crm_allowed(p_org,'activities','activities.read',false))
$$;
revoke all on function public.workspace_personal_performance_available(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_personal_performance_available(uuid) to authenticated;
