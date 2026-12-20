-- Prospective, optional, calendar-time first-response target. No historical backfill.
create table private.support_response_policy (
  singleton boolean primary key default true check (singleton),
  target_minutes integer check (target_minutes between 1 and 43200)
);
alter table private.support_response_policy enable row level security;
revoke all on private.support_response_policy from public, anon, authenticated;
insert into private.support_response_policy (singleton, target_minutes) values (true, null);
alter table public.support_tickets add column first_response_due_at timestamptz;

create function private.snapshot_support_response_target()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_minutes integer;
begin
  select target_minutes into v_minutes from private.support_response_policy where singleton;
  new.first_response_due_at := case when v_minutes is not null and new.response_tracking_started_at is not null
    then new.created_at + pg_catalog.make_interval(mins => v_minutes) end;
  return new;
end;
$$;
revoke all on function private.snapshot_support_response_target() from public, anon, authenticated;
create trigger support_response_target_before_insert before insert on public.support_tickets
for each row execute function private.snapshot_support_response_target();

create function public.support_response_policy_read()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('support.read') or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    then perform private.forbid(); end if;
  return (select jsonb_build_object('target_minutes', target_minutes) from private.support_response_policy where singleton);
end;
$$;
create function public.support_response_policy_set(p_minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_old integer;
begin
  if not private.has_platform_permission('support.read')
    or not private.has_platform_permission('support.manage')
    or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    then perform private.forbid(); end if;
  if p_minutes is not null and p_minutes not between 1 and 43200
    then perform private.fail('Response target is outside the supported range.'); end if;
  select target_minutes into v_old from private.support_response_policy where singleton for update;
  if v_old is not distinct from p_minutes then return; end if;
  update private.support_response_policy set target_minutes = p_minutes where singleton;
  perform private.log_audit('platform', null, 'support.response_policy_changed', 'support_response_policy', null, null,
    jsonb_build_object('previous_target_minutes', v_old, 'target_minutes', p_minutes));
end;
$$;
revoke all on function public.support_response_policy_read() from public, anon, authenticated;
revoke all on function public.support_response_policy_set(integer) from public, anon, authenticated;
grant execute on function public.support_response_policy_read() to authenticated;
grant execute on function public.support_response_policy_set(integer) to authenticated;

