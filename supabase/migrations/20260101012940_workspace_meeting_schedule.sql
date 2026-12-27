-- Reschedule or cancel a single already authorized timed activity; retain all participant and linked-record data.
create function public.workspace_meeting_schedule(
 p_org uuid,p_meeting uuid,p_operation text,p_expected timestamptz default null,
 p_start timestamptz default null,p_end timestamptz default null
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a public.activities%rowtype; editable boolean;
begin
  if p_operation is null or p_operation not in ('read','reschedule','cancel') then return jsonb_build_object('status','invalid'); end if;
  if private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'calendar','calendar.read',false) is not true
    or private.crm_allowed(p_org,'activities','activities.read',false) is not true
    or exists(select 1 from unnest(array['id','type','status','start_at','end_at','updated_at','all_day']) f(name)
      where private.workspace_field_visible(p_org,'activity',f.name) is not true)
  then perform private.forbid(); end if;
  if p_operation='read' then
    select x.* into a from public.activities x where x.organization_id=p_org and x.id=p_meeting
      and x.deleted_at is null and x.type='meeting'
      and private.crm_can(p_org,'calendar','calendar.read',x.owner_id,false)
      and private.crm_can(p_org,'activities','activities.read',x.owner_id,false);
  else
    select x.* into a from public.activities x where x.organization_id=p_org and x.id=p_meeting
      and x.deleted_at is null and x.type='meeting'
      and private.crm_can(p_org,'calendar','calendar.read',x.owner_id,false)
      and private.crm_can(p_org,'activities','activities.read',x.owner_id,false) for update;
  end if;
  if not found then perform private.forbid(); end if;
  editable:=a.status in ('open','in_progress') and not a.all_day
    and private.crm_can(p_org,'activities','activities.update',a.owner_id,true) is true
    and not exists(select 1 from public.organization_memberships m
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and not r.is_superuser
        and f.entity='activity' and f.field in ('status','start_at','end_at') and f.access in ('read','hidden'));
  if p_operation='read' then
    if p_expected is not null or p_start is not null or p_end is not null then return jsonb_build_object('status','invalid'); end if;
    return jsonb_build_object('status','loaded','editable',editable,'start_at',a.start_at,'end_at',a.end_at,'updated_at',a.updated_at);
  end if;
  if not editable then perform private.forbid(); end if;
  if p_expected is null or p_expected is distinct from a.updated_at then return jsonb_build_object('status','stale'); end if;
  if p_operation='reschedule' then
    if p_start is null or p_end is null or p_start>=p_end then return jsonb_build_object('status','invalid'); end if;
    if p_start is not distinct from a.start_at and p_end is not distinct from a.end_at then return jsonb_build_object('status','saved'); end if;
    update public.activities set start_at=p_start,end_at=p_end
      where organization_id=p_org and id=p_meeting;
  else
    if p_start is not null or p_end is not null then return jsonb_build_object('status','invalid'); end if;
    update public.activities set status='cancelled' where organization_id=p_org and id=p_meeting;
  end if;
  perform private.log_audit('organization',p_org,'workspace.meeting.'||p_operation,'activity',p_meeting,
    'Meeting schedule changed',jsonb_build_object('operation',p_operation));
  return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_meeting_schedule(uuid,uuid,text,timestamptz,timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.workspace_meeting_schedule(uuid,uuid,text,timestamptz,timestamptz,timestamptz) to authenticated;
