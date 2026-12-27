-- Existing in-app overdue reminders, with eligibility and a transaction-local delivery ledger.
create table private.workspace_task_reminder_ledger (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  activity_id uuid not null,
  recipient_id uuid not null,
  due_at timestamptz not null,
  primary key (organization_id,activity_id,recipient_id,due_at)
);
alter table private.workspace_task_reminder_ledger enable row level security;
revoke all on private.workspace_task_reminder_ledger from public,anon,authenticated,service_role;

create function private.emit_workspace_overdue_task_notices(p_limit integer default 200)
returns integer language plpgsql volatile security definer set search_path='' as $$
declare emitted integer;
begin
  with eligible as (
    select a.organization_id,a.id,a.owner_id,a.due_at,
      case when p.locale='ar' then 'مهمة متأخرة: ' else 'Overdue task: ' end || a.subject as title
    from public.activities a
    join public.organizations o on o.id=a.organization_id and o.status='active'
    join public.organization_memberships m on m.organization_id=a.organization_id and m.user_id=a.owner_id
      and m.status='active' and m.license_key='full'
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    left join public.profiles p on p.id=a.owner_id
    where a.type='task' and a.status in ('open','in_progress') and a.deleted_at is null
      and a.due_at<=statement_timestamp() and a.due_at>statement_timestamp()-interval '30 days'
      and private.module_enabled(a.organization_id,'activities') is true
      and exists(select 1 from public.subscriptions s where s.organization_id=a.organization_id
        and ((s.status='active' and (s.billing_cycle='custom' or s.current_period_end is null or s.current_period_end>statement_timestamp()))
          or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
          or (s.status='grace' and s.grace_ends_at>statement_timestamp())))
      and (r.is_superuser or exists(
        select 1 from public.role_permissions rp
        where rp.organization_id=m.organization_id and rp.role_id=m.role_id and rp.permission_key='activities.read'))
      and not exists(select 1 from private.workspace_task_reminder_ledger l
        where l.organization_id=a.organization_id and l.activity_id=a.id and l.recipient_id=a.owner_id and l.due_at=a.due_at)
      and not exists(select 1 from public.notifications n where n.organization_id=a.organization_id and n.user_id=a.owner_id
        and n.type='task.overdue' and n.data->>'activity_id'=a.id::text and n.data->>'due_at' is null
        and n.created_at>=a.due_at)
    order by a.due_at,a.id
    limit greatest(1,least(200,coalesce(p_limit,200)))
    for update of a skip locked
  ), claimed as (
    insert into private.workspace_task_reminder_ledger(organization_id,activity_id,recipient_id,due_at)
    select organization_id,id,owner_id,due_at from eligible
    on conflict do nothing returning organization_id,activity_id,recipient_id,due_at
  )
  insert into public.notifications(organization_id,user_id,type,title,body,link,data)
  select e.organization_id,e.owner_id,'task.overdue',left(e.title,300),null,'/app/activities',
    jsonb_build_object('activity_id',e.id,'due_at',e.due_at)
  from eligible e join claimed c on c.organization_id=e.organization_id and c.activity_id=e.id
    and c.recipient_id=e.owner_id and c.due_at=e.due_at;
  get diagnostics emitted=row_count;
  return emitted;
end;
$$;
revoke all on function private.emit_workspace_overdue_task_notices(integer) from public,anon,authenticated,service_role;
-- Avoid ambiguity between the scheduled-subscription loop record and the renewal role alias.
create or replace function public.run_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb := '{}'::jsonb;
  v_n int;
  scheduled_subscription record;
begin
  -- Scheduled package changes due
  for scheduled_subscription in select s.* from public.subscriptions s
           where s.scheduled_change is not null and (s.scheduled_change ->> 'effective_at')::timestamptz <= now()
             and s.status in ('active', 'trialing', 'grace') loop
    update public.subscriptions set package_version_id = (scheduled_subscription.scheduled_change ->> 'package_version_id')::uuid,
      price = coalesce((scheduled_subscription.scheduled_change ->> 'price')::numeric, price), scheduled_change = null
    where id = scheduled_subscription.id;
    perform private.ensure_module_activations(scheduled_subscription.organization_id);
    insert into public.subscription_history (subscription_id, organization_id, event, from_status, to_status, details)
    values (scheduled_subscription.id, scheduled_subscription.organization_id, 'scheduled_change_applied', scheduled_subscription.status, scheduled_subscription.status, scheduled_subscription.scheduled_change);
  end loop;

  -- Trials and periods that ended → grace (or expired when no grace)
  with moved as (
    update public.subscriptions s set
      status = case when s.grace_period_days > 0 then 'grace'::public.subscription_status else 'expired'::public.subscription_status end,
      grace_ends_at = case when s.grace_period_days > 0 then now() + make_interval(days => s.grace_period_days) else null end
    where (s.status = 'trialing' and s.trial_ends_at <= now())
       or (s.status = 'active' and s.billing_cycle <> 'custom' and s.current_period_end <= now())
    returning s.id, s.organization_id, s.status
  )
  insert into public.subscription_history (subscription_id, organization_id, event, to_status)
  select id, organization_id, 'period_ended', status from moved;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('subscriptions_period_ended', v_n);

  with expired as (
    update public.subscriptions s set status = 'expired'
    where s.status = 'grace' and s.grace_ends_at <= now()
    returning s.id, s.organization_id
  )
  insert into public.subscription_history (subscription_id, organization_id, event, from_status, to_status)
  select id, organization_id, 'grace_expired', 'grace', 'expired' from expired;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('subscriptions_expired', v_n);

  -- Renewal reminders 7 days ahead (once per period)
  insert into public.notifications (organization_id, user_id, type, title, body, link)
  select s.organization_id, m.user_id, 'subscription.renewal_reminder',
         'Subscription renews soon', 'Your subscription period ends on ' || to_char(s.current_period_end, 'YYYY-MM-DD') || '.', '/app/settings/subscription'
  from public.subscriptions s
  join public.organization_memberships m on m.organization_id = s.organization_id and m.status = 'active'
  join public.organization_roles r on r.id = m.role_id and r.is_superuser
  where s.status = 'active' and s.current_period_end between now() and now() + interval '7 days'
    and not exists (select 1 from public.notifications n where n.user_id = m.user_id and n.type = 'subscription.renewal_reminder'
                    and n.created_at > s.current_period_end - interval '8 days');

  -- Quotation validity expiry
  perform private.allow_workflow('quotation');
  with exp as (
    update public.quotations q set customer_status = 'expired'
    from public.quotation_versions v
    where v.id = q.current_version_id and q.customer_status = 'sent' and v.valid_until < current_date
    returning q.id, q.organization_id, q.current_version_id
  )
  insert into public.quotation_responses (organization_id, quotation_id, version_id, event, channel)
  select organization_id, id, current_version_id, 'expired', 'system' from exp;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('quotations_expired', v_n);
  perform private.end_workflow('quotation');

  update public.support_access_grants set status = 'expired' where status = 'approved' and expires_at < now();
  update public.invitations set status = 'expired' where status = 'pending' and expires_at < now();
  update public.billing_invoices set status = 'overdue' where status in ('issued', 'partially_paid') and due_date < current_date and balance_due > 0;

  -- Emit bounded, in-app task reminders using the current assignee and due time.
  v_n := private.emit_workspace_overdue_task_notices(200);
  v_result := v_result || jsonb_build_object('overdue_notifications', v_n);

  delete from public.rate_limits where window_start < now() - interval '1 day';
  return v_result;
end;
$$;
revoke execute on function public.run_maintenance() from public, anon, authenticated;
grant execute on function public.run_maintenance() to service_role;

