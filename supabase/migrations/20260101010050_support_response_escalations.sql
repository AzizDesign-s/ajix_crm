-- Internal, durable escalation ledger. Does not update the ticket or notify anyone.
create table private.support_response_escalations (
  ticket_id uuid primary key references public.support_tickets(id) on delete cascade,
  due_at timestamptz not null,
  marked_at timestamptz not null
);
alter table private.support_response_escalations enable row level security;
revoke all on private.support_response_escalations from public, anon, authenticated;

create index support_response_overdue_scan_idx on public.support_tickets(first_response_due_at, id)
  where first_response_due_at is not null and first_staff_public_reply_at is null
    and status in ('open', 'in_progress', 'waiting_on_customer');

create function public.mark_support_response_escalations(p_limit integer default 100)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp(); v_count integer;
begin
  if coalesce((select auth.jwt())->>'role', '') <> 'service_role' then perform private.forbid(); end if;
  with candidates as (
    select t.id, t.first_response_due_at from public.support_tickets t
    where t.first_response_due_at < v_now
      and t.first_staff_public_reply_at is null
      and t.status in ('open', 'in_progress', 'waiting_on_customer')
      and not exists (select 1 from private.support_response_escalations e where e.ticket_id = t.id)
    order by t.first_response_due_at, t.id
    limit greatest(1, least(100, coalesce(p_limit, 100)))
    for update of t skip locked
  )
  insert into private.support_response_escalations(ticket_id, due_at, marked_at)
    select id, first_response_due_at, v_now from candidates
    on conflict (ticket_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.platform_support_response_escalations(p_tickets uuid[])
returns table(ticket_id uuid, marked_at timestamptz, active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('support.read') or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    then perform private.forbid(); end if;
  if coalesce(cardinality(p_tickets), 0) > 100 then
    raise exception 'Escalation read exceeds page limit' using errcode = '22023';
  end if;
  return query
    select e.ticket_id, e.marked_at,
      (t.first_staff_public_reply_at is null and t.status in ('open', 'in_progress', 'waiting_on_customer'))
    from private.support_response_escalations e join public.support_tickets t on t.id = e.ticket_id
    where e.ticket_id = any(p_tickets);
end;
$$;
revoke all on function public.mark_support_response_escalations(integer) from public, anon, authenticated;
grant execute on function public.mark_support_response_escalations(integer) to service_role;
revoke all on function public.platform_support_response_escalations(uuid[]) from public, anon, authenticated;
grant execute on function public.platform_support_response_escalations(uuid[]) to authenticated;

