-- Draft schedule timing only. No scheduler or workflow worker consumes these rows.
create table private.workspace_workflow_schedule_drafts (
  organization_id uuid not null,
  workflow_id uuid not null,
  revision integer not null check(revision between 1 and 12),
  cadence text not null check(cadence in ('daily','weekly')),
  weekday integer check(weekday between 1 and 7),
  wall_time time not null,
  timezone text not null,
  trigger_event text not null,
  conditions jsonb not null,
  actions jsonb not null,
  max_runs_per_hour integer not null,
  recorded_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  primary key (organization_id,workflow_id,revision),
  foreign key (organization_id,workflow_id) references public.automation_workflows(organization_id,id) on delete cascade
);
alter table private.workspace_workflow_schedule_drafts enable row level security;
revoke all on private.workspace_workflow_schedule_drafts from public,anon,authenticated,service_role;

create function private.workspace_next_schedule_time(
  p_zone text,p_cadence text,p_weekday integer,p_wall time,p_now timestamptz
) returns timestamptz language plpgsql stable set search_path='' as $$
declare
  day date := (p_now at time zone p_zone)::date;
  wall timestamp;
  instant timestamptz;
begin
  for step in 0..14 loop
    if p_cadence='weekly' and extract(isodow from day+step)<>p_weekday then continue; end if;
    wall := (day+step)+p_wall;
    instant := wall at time zone p_zone;
    if instant>p_now and (instant at time zone p_zone)=wall then return instant; end if;
  end loop;
  return null;
end;
$$;
revoke all on function private.workspace_next_schedule_time(text,text,integer,time,timestamptz) from public,anon,authenticated,service_role;

create function public.workspace_workflow_schedule_draft(
  p_org uuid,p_workflow uuid,p_cadence text default null,p_wall time default null,p_weekday integer default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  w public.automation_workflows%rowtype;
  d private.workspace_workflow_schedule_drafts%rowtype;
  zone text;
  actor uuid := (select auth.uid());
  unsupported boolean;
begin
  if actor is null or coalesce((select auth.jwt())->>'aal','') <> 'aal2'
    or private.crm_allowed(p_org,'automation','automation.manage',true) is not true
    or not exists(select 1 from public.organization_memberships
      where organization_id=p_org and user_id=actor and status='active' and license_key='full') then
    perform private.forbid();
  end if;
  select * into w from public.automation_workflows where id=p_workflow and organization_id=p_org for no key update;
  if not found then perform private.forbid(); end if;
  select timezone into zone from public.organizations where id=p_org;
  select * into d from private.workspace_workflow_schedule_drafts
    where organization_id=p_org and workflow_id=p_workflow order by revision desc limit 1;
  unsupported := exists(select 1 from jsonb_array_elements(w.actions) a
    where (a->>'type') is null or a->>'type' not in ('assign_owner','create_task','notify','update_field','add_tag'));
  if p_cadence is null and (p_wall is not null or p_weekday is not null) then
    raise exception 'Invalid schedule timing' using errcode='22023';
  end if;
  if p_cadence is not null then
    if unsupported then return jsonb_build_object('status','unsupported'); end if;
    if p_cadence not in ('daily','weekly') or p_wall is null or p_wall>='24:00'::time
      or extract(second from p_wall)<>0
      or (p_cadence='weekly' and (p_weekday is null or p_weekday not between 1 and 7))
      or (p_cadence='daily' and p_weekday is not null) then
      raise exception 'Invalid schedule timing' using errcode='22023';
    end if;
    if coalesce(d.revision,0)>=12 then return jsonb_build_object('status','limit'); end if;
    insert into private.workspace_workflow_schedule_drafts(organization_id,workflow_id,revision,cadence,weekday,
      wall_time,timezone,trigger_event,conditions,actions,max_runs_per_hour,recorded_by)
    values(p_org,p_workflow,coalesce(d.revision,0)+1,p_cadence,p_weekday,p_wall,zone,w.trigger_event,w.conditions,
      w.actions,w.max_runs_per_hour,actor) returning * into d;
  elsif d.revision is null then
    return jsonb_build_object('status',case when unsupported then 'unsupported' else 'empty' end);
  end if;
  if unsupported or d.timezone is distinct from zone or d.trigger_event is distinct from w.trigger_event
    or d.conditions is distinct from w.conditions or d.actions is distinct from w.actions
    or d.max_runs_per_hour is distinct from w.max_runs_per_hour then
    return jsonb_build_object('status','changed');
  end if;
  return jsonb_build_object('status','draft','revision',d.revision,'timezone',d.timezone,
    'next_candidate',private.workspace_next_schedule_time(d.timezone,d.cadence,d.weekday,d.wall_time,statement_timestamp()));
end;
$$;
revoke all on function public.workspace_workflow_schedule_draft(uuid,uuid,text,time,integer) from public,anon,authenticated,service_role;
grant execute on function public.workspace_workflow_schedule_draft(uuid,uuid,text,time,integer) to authenticated;
