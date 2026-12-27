-- Availability may only summarize work the caller could already open.
create function public.workspace_calendar_availability(p_org uuid,p_day date default null,p_owner uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid()); v_role uuid; v_super boolean; zone text; hours jsonb; today date;
  start_wall timestamp; end_wall timestamp; start_at timestamptz; end_at timestamptz; result jsonb;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found or private.crm_can(p_org,'calendar','calendar.read',actor,false) is not true
    or private.crm_can(p_org,'activities','activities.read',actor,false) is not true
    or (private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,
      jsonb_build_object('start_at',true,'end_at',true,'owner_id',true,'status',true))
      ?& array['start_at','end_at','owner_id','status']) is not true then perform private.forbid(); end if;
  if p_day is null and p_owner is null then
    return jsonb_build_object('status','people','owners',coalesce((
      select jsonb_agg(person.user_id order by (person.user_id=actor) desc,person.user_id)
      from (select m.user_id from public.organization_memberships m where m.organization_id=p_org
        and m.status='active' and m.license_key='full'
        and private.crm_can(p_org,'calendar','calendar.read',m.user_id,false)
        and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
        order by (m.user_id=actor) desc,m.user_id limit 100) person
    ),'[]'));
  end if;
  if p_day is null or p_owner is null or not exists(select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=p_owner and m.status='active' and m.license_key='full')
    or private.crm_can(p_org,'calendar','calendar.read',p_owner,false) is not true
    or private.crm_can(p_org,'activities','activities.read',p_owner,false) is not true then perform private.forbid(); end if;

  select o.timezone,s.business_hours into zone,hours from public.organizations o
    join public.organization_settings s on s.organization_id=o.id where o.id=p_org;
  if zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=zone)
    or (hours->>'start' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true
    or (hours->>'end' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true
    or (jsonb_typeof(hours->'days')='array') is not true then return jsonb_build_object('status','missingHours'); end if;
  today := (statement_timestamp() at time zone zone)::date;
  if p_day<today or p_day>today+14 then return jsonb_build_object('status','invalid'); end if;
  if not (hours->'days' @> to_jsonb(array[extract(isodow from p_day)::int-1])) then
    return jsonb_build_object('status','nonworking');
  end if;
  start_wall := p_day + (hours->>'start')::time;
  end_wall := p_day + (hours->>'end')::time;
  start_at := start_wall at time zone zone;
  end_at := end_wall at time zone zone;
  if start_at>=end_at or (start_at at time zone zone)<>start_wall or (end_at at time zone zone)<>end_wall
    or end_at-start_at>interval '25 hours' then return jsonb_build_object('status','missingHours'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('from',slot.slot_start,'to',slot.slot_end,'busy',exists(
    select 1 from public.activities a where a.organization_id=p_org and a.owner_id=p_owner
      and a.deleted_at is null and a.status<>'cancelled'
      and a.start_at<slot.slot_end and a.end_at>slot.slot_start and a.end_at>a.start_at
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
  )) order by slot.slot_start),'[]') into result
  from (
    select i as slot_start,least(i+interval '30 minutes',end_at) as slot_end
    from generate_series(start_at,end_at-interval '1 microsecond',interval '30 minutes') as i
  ) slot;
  return jsonb_build_object('status','available','slots',result);
end;
$$;
revoke all on function public.workspace_calendar_availability(uuid,date,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_calendar_availability(uuid,date,uuid) to authenticated;