-- One explicitly selected internal rule; no external actions and no subscription writes.
create table private.platform_automation_schedule (
  singleton boolean primary key default true check (singleton),
  draft_id uuid references private.platform_automation_drafts(id)
);
insert into private.platform_automation_schedule default values;
create table private.platform_automation_runs (
  draft_id uuid not null references private.platform_automation_drafts(id),
  run_day date not null,
  evaluated_at timestamptz not null,
  matched_count bigint not null check (matched_count >= 0),
  primary key (draft_id, run_day)
);
alter table private.platform_automation_schedule enable row level security;
alter table private.platform_automation_runs enable row level security;
revoke all on private.platform_automation_schedule, private.platform_automation_runs from public, anon, authenticated;

create function public.platform_automation_schedule_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;
  return (
    select jsonb_build_object('draft_id', s.draft_id, 'name', d.name, 'last_run', (
      select jsonb_build_object('at', r.evaluated_at, 'matches', r.matched_count)
      from private.platform_automation_runs r where r.draft_id = s.draft_id order by r.run_day desc limit 1
    ))
    from private.platform_automation_schedule s
    left join private.platform_automation_drafts d on d.id = s.draft_id
  );
end;
$$;

create function public.set_platform_automation_schedule(p_draft_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('settings.manage')
     or not private.has_platform_permission('subscriptions.read')
     or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    perform private.forbid();
  end if;
  if p_draft_id is not null and not exists (
    select 1 from private.platform_automation_preview_history h where h.draft_id = p_draft_id
  ) then raise exception 'Record a preview before enabling this rule' using errcode = '22023'; end if;
  update private.platform_automation_schedule set draft_id = p_draft_id
    where singleton and draft_id is distinct from p_draft_id;
  if found then
    perform private.log_audit('platform', null,
      case when p_draft_id is null then 'automation.schedule.pause' else 'automation.schedule.enable' end,
      'platform_automation_draft', p_draft_id, 'Internal deadline evaluation schedule changed');
  end if;
end;
$$;

create function public.evaluate_platform_automation_schedule() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_draft uuid;
  v_days int;
  v_now timestamptz;
  v_day date;
  v_end timestamptz;
  v_matches bigint;
begin
  -- Serialize workers and pause/enable changes against the same small row.
  select draft_id into v_draft from private.platform_automation_schedule where singleton for update;
  if v_draft is null then return 'paused'; end if;
  v_now := clock_timestamp();
  v_day := (v_now at time zone 'UTC')::date;
  if exists (select 1 from private.platform_automation_runs where draft_id = v_draft and run_day = v_day)
    then return 'already_recorded'; end if;

  select deadline_days into v_days from private.platform_automation_drafts where id = v_draft;
  v_end := v_now + make_interval(secs => v_days * 86400);
  select count(*) into v_matches from public.subscriptions s
    where (s.status = 'active' and s.current_period_end >= v_now and s.current_period_end < v_end)
       or (s.status = 'trialing' and s.trial_ends_at >= v_now and s.trial_ends_at < v_end)
       or (s.status = 'grace' and s.grace_ends_at >= v_now and s.grace_ends_at < v_end);
  insert into private.platform_automation_runs(draft_id, run_day, evaluated_at, matched_count)
    values (v_draft, v_day, v_now, v_matches)
    on conflict (draft_id, run_day) do nothing;
  if not found then return 'already_recorded'; end if;

  perform private.log_audit('platform', null, 'automation.schedule.evaluated', 'platform_automation_draft',
    v_draft, 'Internal subscription deadline evaluation recorded',
    jsonb_build_object('run_day', v_day, 'matched_count', v_matches), 'system');
  return 'recorded';
end;
$$;

revoke all on function public.platform_automation_schedule_status() from public, anon, authenticated;
revoke all on function public.set_platform_automation_schedule(uuid) from public, anon, authenticated;
revoke all on function public.evaluate_platform_automation_schedule() from public, anon, authenticated;
grant execute on function public.platform_automation_schedule_status() to authenticated;
grant execute on function public.set_platform_automation_schedule(uuid) to authenticated;
grant execute on function public.evaluate_platform_automation_schedule() to service_role;
