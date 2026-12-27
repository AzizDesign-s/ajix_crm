-- Personal in-app delivery control for upcoming meeting/follow-up reminders only.
create table private.workspace_upcoming_activity_preferences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null,
  primary key(organization_id,user_id)
);
alter table private.workspace_upcoming_activity_preferences enable row level security;
revoke all on private.workspace_upcoming_activity_preferences from public,anon,authenticated,service_role;

create function private.workspace_upcoming_preference_key(p_org uuid,p_user uuid) returns bigint
language sql immutable set search_path='' as $$
  select hashtextextended('ajix:upcoming-delivery:' || p_org || ':' || p_user,0);
$$;
revoke all on function private.workspace_upcoming_preference_key(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_upcoming_activity_preference(p_org uuid,p_enabled boolean default null)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare actor uuid := (select auth.uid()); response boolean;
begin
  if actor is null or not private.has_full_workspace_membership(p_org)
    or private.crm_can(p_org,'activities','activities.read',actor,false) is not true then
    perform private.forbid();
  end if;
  if p_enabled is not null then
    perform pg_advisory_xact_lock(private.workspace_upcoming_preference_key(p_org,actor));
    if not private.has_full_workspace_membership(p_org)
      or private.crm_can(p_org,'activities','activities.read',actor,false) is not true then
      perform private.forbid();
    end if;
    insert into private.workspace_upcoming_activity_preferences values(p_org,actor,p_enabled)
      on conflict(organization_id,user_id) do update set enabled=excluded.enabled;
    return p_enabled;
  end if;
  select enabled into response from private.workspace_upcoming_activity_preferences
    where organization_id=p_org and user_id=actor;
  return coalesce(response,true);
end;
$$;
revoke all on function public.workspace_upcoming_activity_preference(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_upcoming_activity_preference(uuid,boolean) to authenticated;

-- Called immediately before claiming a notice. An active settings transaction
-- skips delivery until the next worker run. A completed opt-out is read after
-- taking the lock with a fresh READ COMMITTED snapshot.
create function private.workspace_lock_upcoming_delivery(p_org uuid,p_user uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
  if current_setting('transaction_isolation') <> 'read committed'
    or not pg_try_advisory_xact_lock(private.workspace_upcoming_preference_key(p_org,p_user)) then
    return false;
  end if;
  return not exists(select 1 from private.workspace_upcoming_activity_preferences
    where organization_id=p_org and user_id=p_user and not enabled);
end;
$$;
revoke all on function private.workspace_lock_upcoming_delivery(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.emit_workspace_upcoming_activity_notices(p_limit integer default 100)
returns integer language plpgsql volatile security definer set search_path='' as $$
declare emitted integer;
begin
  with eligible as materialized (
    select a.organization_id,a.id,a.owner_id,coalesce(a.start_at,a.due_at) starts_at,a.type,p.locale
    from public.activities a
    join public.organizations o on o.id=a.organization_id and o.status='active'
    join public.organization_memberships m on m.organization_id=a.organization_id and m.user_id=a.owner_id
      and m.status='active' and m.license_key='full'
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    left join public.profiles p on p.id=a.owner_id
    join lateral (
      select sub.status,sub.billing_cycle,sub.current_period_end,sub.trial_ends_at,sub.grace_ends_at
      from public.subscriptions sub where sub.organization_id=a.organization_id
      order by (sub.status in ('trialing','active','grace','suspended')) desc,sub.created_at desc,sub.id
      limit 1
    ) s on true
    where a.type in ('meeting','follow_up') and not a.all_day and a.deleted_at is null
      and a.status in ('open','in_progress')
      and (a.type='follow_up' or a.start_at is not null)
      and coalesce(a.start_at,a.due_at)>statement_timestamp()
      and coalesce(a.start_at,a.due_at)<=statement_timestamp()+interval '30 minutes'
      and private.module_enabled(a.organization_id,'activities') is true
      and ((s.status='active' and (s.billing_cycle='custom' or s.current_period_end is null or s.current_period_end>statement_timestamp()))
        or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
        or (s.status='grace' and s.grace_ends_at>statement_timestamp()))
      and (r.is_superuser or (
        exists(select 1 from public.role_permissions rp
          where rp.organization_id=a.organization_id and rp.role_id=m.role_id and rp.permission_key='activities.read')
        and not exists(select 1 from public.field_permissions f
          where f.organization_id=a.organization_id and f.role_id=m.role_id and f.entity='activity'
            and f.field in ('start_at','due_at','type','status','owner_id') and f.access='hidden')))
      and not exists(select 1 from private.workspace_upcoming_activity_preferences pref
        where pref.organization_id=a.organization_id and pref.user_id=a.owner_id and not pref.enabled)
      and not exists(select 1 from private.workspace_upcoming_activity_notices n
        where n.organization_id=a.organization_id and n.activity_id=a.id and n.recipient_id=a.owner_id
          and n.starts_at=coalesce(a.start_at,a.due_at))
    order by coalesce(a.start_at,a.due_at),a.id
    limit greatest(1,least(100,coalesce(p_limit,100))) for update of a skip locked
  ), claimed as (
    insert into private.workspace_upcoming_activity_notices(organization_id,activity_id,recipient_id,starts_at)
    select organization_id,id,owner_id,starts_at from eligible
    where private.workspace_lock_upcoming_delivery(organization_id,owner_id)
    on conflict do nothing
    returning organization_id,activity_id,recipient_id,starts_at
  )
  insert into public.notifications(organization_id,user_id,type,title,link,data)
  select e.organization_id,e.owner_id,'activity.upcoming',
    case when e.type='meeting' and e.locale='ar' then 'اجتماع قريب'
         when e.locale='ar' then 'متابعة قريبة'
         when e.type='meeting' then 'Upcoming meeting' else 'Upcoming follow-up' end,
    '/app/activities/' || e.id,
    jsonb_build_object('activity_id',e.id,'starts_at',e.starts_at)
  from claimed c join eligible e on (c.organization_id,c.activity_id,c.recipient_id,c.starts_at)
    =(e.organization_id,e.id,e.owner_id,e.starts_at);
  get diagnostics emitted=row_count;
  return emitted;
end;
$$;
revoke all on function public.emit_workspace_upcoming_activity_notices(integer) from public,anon,authenticated,service_role;
grant execute on function public.emit_workspace_upcoming_activity_notices(integer) to service_role;