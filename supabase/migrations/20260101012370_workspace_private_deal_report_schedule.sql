-- Opt-in, expiring, account-private scheduled refresh of a saved Deals count
-- definition. All/All scoped roles only: no stored Own/Team snapshot can
-- survive a record reassignment and expose a previously unread result later.
-- No email, sharing, financial values, live worker setup or fabricated JWT.

create function private.workspace_deal_builder_counts(p_org uuid,p_start date,p_end date,p_all boolean)
returns table(status text,n bigint) language sql stable security definer set search_path='' as $$
  select d.status,count(*) from public.deals d where d.organization_id=p_org and d.deleted_at is null
    and d.status in ('open','won','lost')
    and d.created_at>=(p_start::timestamp at time zone 'UTC') and d.created_at<((p_end+1)::timestamp at time zone 'UTC')
    and (p_all is true or private.workspace_report_row_visible(p_org,'deals','deals.read',d.owner_id))
  group by d.status;
$$;
revoke all on function private.workspace_deal_builder_counts(uuid,date,date,boolean) from public,anon,authenticated,service_role;

create or replace function public.preview_workspace_custom_report(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $preview$
declare report_key text; source jsonb;
begin
  report_key:=private.workspace_validate_builder_definition(p_org,p_dataset,p_metrics,p_start,p_end);
  if report_key='deals_status_builder' then
    return jsonb_build_object('truncated',false,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('label',g.status,'values',jsonb_build_object('count',g.n))
        order by array_position(array['open','won','lost'],g.status))
      from private.workspace_deal_builder_counts(p_org,p_start,p_end,false) g
    ),'[]'::jsonb));
  end if;
  source:=public.crm_report(p_org,report_key,(p_start::timestamp at time zone 'UTC'),
    ((p_end+1)::timestamp at time zone 'UTC')-interval '1 microsecond','{}'::jsonb)->'rows';
  if source is null or jsonb_typeof(source)<>'array' then return null; end if;
  return jsonb_build_object('truncated',jsonb_array_length(source)>50,'rows',coalesce((
    select jsonb_agg(jsonb_build_object('label',a.row->>'label','values',(
      select jsonb_object_agg(k.value,a.row->k.value) from unnest(p_metrics) k(value))) order by a.ord)
    from (select row,ord from jsonb_array_elements(source) with ordinality j(row,ord) limit 50) a
  ),'[]'::jsonb));
end;
$preview$;

create table private.workspace_builder_schedules (
  definition_id uuid primary key references private.workspace_builder_definitions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null,
  factor_id uuid not null,
  zone text not null,
  frequency text not null check(frequency in ('daily','weekly')),
  next_at timestamptz not null,
  expires_at timestamptz not null,
  unique(organization_id,user_id)
);
create index workspace_builder_schedules_due on private.workspace_builder_schedules(next_at,definition_id);
create table private.workspace_builder_scheduled_results (
  definition_id uuid not null references private.workspace_builder_schedules(definition_id) on delete cascade,
  occurrence_at timestamptz not null,
  ran_at timestamptz not null,
  open_count bigint not null check(open_count>=0),
  won_count bigint not null check(won_count>=0),
  lost_count bigint not null check(lost_count>=0),
  primary key(definition_id,occurrence_at)
);
alter table private.workspace_builder_schedules enable row level security;
alter table private.workspace_builder_scheduled_results enable row level security;
revoke all on private.workspace_builder_schedules,private.workspace_builder_scheduled_results from public,anon,authenticated,service_role;

-- Explicit actor/factor reauthorization using current live role/field and
-- tenant subscription/module state. Never impersonate via request.jwt.claims.
-- The row lock on the organization fences new subscription/module child rows;
-- share locks on existing configuration and target role fence concurrent edits.
create function private.workspace_builder_schedule_authority(p_org uuid,p_actor uuid,p_role uuid,p_factor uuid,p_zone text)
returns boolean language plpgsql volatile set search_path='' as $$
declare superuser boolean; sub public.subscriptions%rowtype; current_zone text;
begin
  select timezone into current_zone from public.organizations where id=p_org and status='active' for update nowait;
  if not found or current_zone is distinct from p_zone then return false; end if;
  select r.is_superuser into superuser from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=p_actor and m.role_id=p_role and m.status='active' and m.license_key='full'
    for share of m for update of r nowait;
  if not found then return false; end if;
  if to_regclass('auth.mfa_factors') is null then return false; end if;
  perform 1 from auth.mfa_factors where id=p_factor and user_id=p_actor and status='verified' for share nowait;
  if not found then return false; end if;
  perform 1 from public.subscriptions where organization_id=p_org order by id for share nowait;
  select * into sub from public.subscriptions where organization_id=p_org
    order by (status in ('trialing','active','grace','suspended')) desc,created_at desc,id limit 1 for share nowait;
  if not found or (
    (sub.status='active' and (sub.billing_cycle='custom' or sub.current_period_end is null or sub.current_period_end>statement_timestamp()))
    or (sub.status='trialing' and (sub.trial_ends_at is null or sub.trial_ends_at>statement_timestamp()))
    or (sub.status='grace' and sub.grace_ends_at>statement_timestamp())) is not true then return false; end if;
  -- The registry is small and rarely written. NOWAIT avoids waiting behind platform configuration changes.
  lock table public.module_dependencies in share mode nowait;
  perform 1 from public.modules order by key for share nowait;
  perform 1 from public.role_permissions where organization_id=p_org and role_id=p_role order by permission_key for share nowait;
  perform 1 from public.field_permissions where organization_id=p_org and role_id=p_role order by entity,field for share nowait;
  perform 1 from public.organization_module_activations where organization_id=p_org order by module_key for share nowait;
  perform 1 from public.organization_module_entitlements where organization_id=p_org order by module_key for share nowait;
  -- No record-scope widening: both reports and source dataset must be All.
  return private.module_enabled(p_org,'reports') is true and private.module_enabled(p_org,'deals') is true
    and (superuser or (
      (select count(*) from public.role_permissions rp where rp.organization_id=p_org and rp.role_id=p_role
        and rp.permission_key in ('reports.read','deals.read') and rp.scope='all')=2
      and private.workspace_remove_hidden_projection(p_org,p_role,'deal',false,'{"status":true,"created_at":true}'::jsonb)
        ?& array['status','created_at']));
end;
$$;
revoke all on function private.workspace_builder_schedule_authority(uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function private.workspace_builder_schedule_next(p_zone text,p_frequency text,p_now timestamptz)
returns timestamptz language sql stable set search_path='' as $$
  select private.workspace_next_schedule_time(p_zone,p_frequency,
    case when p_frequency='weekly' then 1 else null end,'00:00'::time,p_now);
$$;
revoke all on function private.workspace_builder_schedule_next(text,text,timestamptz) from public,anon,authenticated,service_role;

create function public.read_workspace_builder_schedule(p_org uuid,p_definition uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); d private.workspace_builder_definitions%rowtype; plan private.workspace_builder_schedules%rowtype;
begin
  perform private.require_workspace_builder_definitions(p_org);
  select * into d from private.workspace_builder_definitions where id=p_definition and organization_id=p_org and user_id=actor;
  if not found then perform private.forbid(); end if;
  if d.dataset<>'deals' or d.metrics<>array['count'] or private.permission_scope(p_org,'reports.read') is distinct from 'all'::public.record_scope
    or private.permission_scope(p_org,'deals.read') is distinct from 'all'::public.record_scope then
    return jsonb_build_object('status','unsupported'); end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' then return jsonb_build_object('status','mfa_needed'); end if;
  perform private.workspace_validate_builder_definition(p_org,d.dataset,d.metrics,d.start_date,d.end_date);
  select * into plan from private.workspace_builder_schedules where organization_id=p_org and user_id=actor for share nowait;
  if not found then return jsonb_build_object('status','off'); end if;
  if plan.expires_at<=statement_timestamp() then return jsonb_build_object('status','off'); end if;
  if private.workspace_builder_schedule_authority(p_org,actor,plan.role_id,plan.factor_id,plan.zone) is not true then
    return jsonb_build_object('status','off'); end if;
  if plan.definition_id<>d.id then return jsonb_build_object('status','occupied'); end if;
  return jsonb_build_object('status','active','frequency',plan.frequency,'zone',plan.zone,'nextAt',plan.next_at,'expiresAt',plan.expires_at,
    'history',coalesce((select jsonb_agg(jsonb_build_object('dueAt',r.occurrence_at,'ranAt',r.ran_at,
       'counts',jsonb_build_object('open',r.open_count,'won',r.won_count,'lost',r.lost_count)) order by r.occurrence_at desc)
       from private.workspace_builder_scheduled_results r where r.definition_id=d.id),'[]'::jsonb));
exception when lock_not_available or deadlock_detected then return jsonb_build_object('status','busy');
end;
$$;
revoke all on function public.read_workspace_builder_schedule(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_workspace_builder_schedule(uuid,uuid) to authenticated;

create function public.set_workspace_builder_schedule(p_org uuid,p_definition uuid,p_enable boolean,p_frequency text default null)
returns text language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); role_id uuid; verified uuid; zone text; due timestamptz; d private.workspace_builder_definitions%rowtype;
  plan private.workspace_builder_schedules%rowtype;
begin
  perform private.require_workspace_builder_definitions(p_org);
  select * into d from private.workspace_builder_definitions where id=p_definition and organization_id=p_org and user_id=actor for update nowait;
  if not found then perform private.forbid(); end if;
  if p_enable is false and p_frequency is null then
    delete from private.workspace_builder_schedules where definition_id=d.id and organization_id=p_org and user_id=actor;
    if found then perform private.log_audit('organization',p_org,'workspace.private_report_schedule.disabled','workspace_builder_schedule',null,null,'{}'::jsonb); end if;
    return 'off';
  end if;
  if p_enable is not true or p_frequency is null or p_frequency not in ('daily','weekly') then
    raise exception 'Invalid schedule request' using errcode='22023'; end if;
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' then return 'mfa_needed'; end if;
  if d.dataset<>'deals' or d.metrics<>array['count'] or private.permission_scope(p_org,'reports.read') is distinct from 'all'::public.record_scope
    or private.permission_scope(p_org,'deals.read') is distinct from 'all'::public.record_scope then return 'unsupported'; end if;
  perform private.workspace_validate_builder_definition(p_org,d.dataset,d.metrics,d.start_date,d.end_date);
  if to_regclass('auth.mfa_factors') is null then return 'unsupported'; end if;
  select id into verified from auth.mfa_factors where user_id=actor and status='verified' order by id limit 1;
  select m.role_id,o.timezone into role_id,zone from public.organization_memberships m join public.organizations o
    on o.id=m.organization_id where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if verified is null or role_id is null or private.workspace_builder_schedule_authority(p_org,actor,role_id,verified,zone) is not true then return 'unsupported'; end if;
  select * into plan from private.workspace_builder_schedules where organization_id=p_org and user_id=actor for update nowait;
  if found then
    if plan.expires_at>statement_timestamp() and private.workspace_builder_schedule_authority(p_org,actor,plan.role_id,plan.factor_id,plan.zone) is true then
      if plan.definition_id=d.id and plan.frequency=p_frequency then return 'active'; end if;
      return 'occupied';
    end if;
    delete from private.workspace_builder_schedules where definition_id=plan.definition_id;
  end if;
  due:=private.workspace_builder_schedule_next(zone,p_frequency,statement_timestamp());
  if due is null then return 'unsupported'; end if;
  insert into private.workspace_builder_schedules(definition_id,organization_id,user_id,role_id,factor_id,zone,frequency,next_at,expires_at)
    values(d.id,p_org,actor,role_id,verified,zone,p_frequency,due,statement_timestamp()+interval '720 hours')
    on conflict(organization_id,user_id) do nothing;
  if not found then return 'occupied'; end if;
  perform private.log_audit('organization',p_org,'workspace.private_report_schedule.enabled','workspace_builder_schedule',null,null,jsonb_build_object('frequency',p_frequency));
  return 'active';
exception when lock_not_available or deadlock_detected then return 'busy';
end;
$$;
revoke all on function public.set_workspace_builder_schedule(uuid,uuid,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.set_workspace_builder_schedule(uuid,uuid,boolean,text) to authenticated;

create function public.run_workspace_builder_schedules()
returns integer language plpgsql volatile security definer set search_path='' as $$
declare plan private.workspace_builder_schedules%rowtype; d private.workspace_builder_definitions%rowtype;
  v_now timestamptz:=statement_timestamp(); next_due timestamptz; inserted integer; total integer:=0;
begin
  if current_setting('transaction_isolation')<>'read committed' then return 0; end if;
  for plan in select * from private.workspace_builder_schedules where next_at<=v_now or expires_at<=v_now
    order by next_at,definition_id limit 10 for update skip locked loop
    begin
      if plan.expires_at<=v_now or private.workspace_builder_schedule_authority(plan.organization_id,plan.user_id,plan.role_id,plan.factor_id,plan.zone) is not true then
        delete from private.workspace_builder_schedules where definition_id=plan.definition_id; continue; end if;
      select * into d from private.workspace_builder_definitions where id=plan.definition_id and organization_id=plan.organization_id
        and user_id=plan.user_id for share nowait;
      if not found or d.dataset<>'deals' or d.metrics<>array['count'] then
        delete from private.workspace_builder_schedules where definition_id=plan.definition_id; continue; end if;
      next_due:=private.workspace_builder_schedule_next(plan.zone,plan.frequency,v_now);
      if next_due is null then delete from private.workspace_builder_schedules where definition_id=plan.definition_id; continue; end if;
      update private.workspace_builder_schedules set next_at=next_due where definition_id=plan.definition_id;
      -- The maintenance cron is daily. Record at most one actual run, up to 26 hours late;
      -- older missed windows are not fabricated or retroactively backfilled.
      if plan.next_at<v_now-interval '26 hours' then continue; end if;
      insert into private.workspace_builder_scheduled_results(definition_id,occurrence_at,ran_at,open_count,won_count,lost_count)
        select d.id,plan.next_at,v_now,
          coalesce(max(g.n) filter(where g.status='open'),0),
          coalesce(max(g.n) filter(where g.status='won'),0),
          coalesce(max(g.n) filter(where g.status='lost'),0)
        from private.workspace_deal_builder_counts(d.organization_id,d.start_date,d.end_date,true) g
        on conflict do nothing;
      get diagnostics inserted=row_count; total:=total+inserted;
      delete from private.workspace_builder_scheduled_results r where r.definition_id=d.id and r.occurrence_at in (
        select x.occurrence_at from private.workspace_builder_scheduled_results x where x.definition_id=d.id
        order by x.occurrence_at desc offset 10);
    exception when lock_not_available or deadlock_detected then
      null; -- release subtransaction locks and retry next maintenance tick without consuming a run
    end;
  end loop;
  return total;
end;
$$;
revoke all on function public.run_workspace_builder_schedules() from public,anon,authenticated,service_role;
grant execute on function public.run_workspace_builder_schedules() to service_role;

