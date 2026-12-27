-- Personal targets are separate from workspace-wide targets and do not modify any deal.
create table private.workspace_personal_sales_targets (
  membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  month_start date not null check (extract(day from month_start)=1),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  target numeric(14,2) not null check (target>0),
  configured_by uuid not null,
  configured_at timestamptz not null default statement_timestamp(),
  primary key(membership_id,month_start,currency)
);
alter table private.workspace_personal_sales_targets enable row level security;
revoke all on private.workspace_personal_sales_targets from public,anon,authenticated,service_role;

create function public.workspace_personal_sales_target(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  v_actor uuid := (select auth.uid());
  v_member uuid;
  v_role uuid;
  v_super boolean;
  v_period record;
  v_target numeric;
  v_achieved numeric;
begin
  if v_actor is null or not private.org_can_read(p_org) then perform private.forbid(); end if;
  select m.id,r.id,r.is_superuser into v_member,v_role,v_super
    from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  select * into v_period from private.workspace_sales_target_period(p_org);
  if not found then perform private.forbid(); end if;
  select t.target into v_target from private.workspace_personal_sales_targets t
    where t.membership_id=v_member and t.month_start=v_period.month_start and t.currency=v_period.currency;
  if private.crm_can(p_org,'deals','deals.read',v_actor,false) and (v_super or not exists (
    select 1 from public.field_permissions
      where organization_id=p_org and role_id=v_role and entity='deal' and access='hidden'
        and field in ('value','currency','owner_id','status','won_at')
  )) then
    select coalesce(sum(d.value),0) into v_achieved from public.deals d
      where d.organization_id=p_org and d.owner_id=v_actor and d.status='won' and d.deleted_at is null
        and d.currency=v_period.currency and d.won_at >= (v_period.month_start::timestamp at time zone v_period.timezone)
        and d.won_at < least(((v_period.month_start+interval '1 month') at time zone v_period.timezone),statement_timestamp());
  end if;
  return jsonb_build_object('month',v_period.month_start,'currency',v_period.currency,
    'target',v_target::text,'achieved',v_achieved::text,
    'percentage',case when v_target>0 and v_achieved is not null then round(v_achieved*100/v_target,1)::text end);
end;
$$;

create function private.workspace_personal_target_candidates(p_org uuid)
returns table(id uuid,name text) language sql stable security definer set search_path='' as $$
  select target.id,coalesce(nullif(btrim(p.full_name),''),'')
  from public.organization_memberships actor
  join public.organization_roles a on a.organization_id=actor.organization_id and a.id=actor.role_id
  join public.organization_memberships target on target.organization_id=actor.organization_id
  join public.organization_roles r on r.organization_id=target.organization_id and r.id=target.role_id
  left join public.profiles p on p.id=target.user_id
  where actor.organization_id=p_org and actor.user_id=(select auth.uid()) and actor.status='active' and actor.license_key='full'
    and coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_allowed(p_org,'team','team.manage',true)
    and private.crm_allowed(p_org,'deals','deals.read',true)
    and target.user_id<>actor.user_id and target.status='active' and target.license_key='full'
    and (a.is_superuser or (not r.is_superuser and r.rank<a.rank))
    and (
       private.permission_scope(p_org,'deals.read')='all'
       or (private.permission_scope(p_org,'deals.read')='team' and actor.team_id is not null and actor.team_id=target.team_id)
    )
    and private.module_enabled(p_org,'deals')
    and (r.is_superuser or exists(select 1 from public.role_permissions rp
      where rp.organization_id=p_org and rp.role_id=target.role_id and rp.permission_key='deals.read'))
$$;
revoke all on function private.workspace_personal_target_candidates(uuid) from public,anon,authenticated,service_role;

create function public.workspace_personal_target_recipients(p_org uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by c.name,c.id),'[]')
  from (select * from private.workspace_personal_target_candidates(p_org) order by name,id limit 100) c
$$;

create function public.set_workspace_personal_sales_target(p_org uuid,p_member uuid,p_month date,p_currency text,p_target numeric)
returns text language plpgsql volatile security definer set search_path='' as $$
declare v_period record;
begin
  if not exists(select 1 from private.workspace_personal_target_candidates(p_org) where id=p_member)
    then perform private.forbid(); end if;
  if p_target is null or p_target<=0 or p_target>=1000000000000 or p_target<>trunc(p_target,2)
    then raise exception 'Enter a positive target with up to two decimal digits' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  if not exists(select 1 from private.workspace_personal_target_candidates(p_org) where id=p_member)
    then perform private.forbid(); end if;
  select * into v_period from private.workspace_sales_target_period(p_org);
  if not found or p_month is distinct from v_period.month_start or p_currency is distinct from v_period.currency then return 'stale'; end if;
  insert into private.workspace_personal_sales_targets as prior(membership_id,month_start,currency,target,configured_by)
    values(p_member,v_period.month_start,v_period.currency,p_target,(select auth.uid()))
    on conflict(membership_id,month_start,currency) do update set target=excluded.target,configured_by=excluded.configured_by,
      configured_at=statement_timestamp() where prior.target is distinct from excluded.target;
  if not found then return 'unchanged'; end if;
  perform private.log_audit('organization',p_org,'employee_sales_target.configured','organization_memberships',p_member,
    'Personal sales target configured',jsonb_build_object('month_start',v_period.month_start,'currency',v_period.currency));
  return 'saved';
end;
$$;

revoke all on function public.workspace_personal_sales_target(uuid),public.workspace_personal_target_recipients(uuid),
  public.set_workspace_personal_sales_target(uuid,uuid,date,text,numeric) from public,anon,authenticated,service_role;
grant execute on function public.workspace_personal_sales_target(uuid),public.workspace_personal_target_recipients(uuid),
  public.set_workspace_personal_sales_target(uuid,uuid,date,text,numeric) to authenticated;
