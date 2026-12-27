-- Internal meeting participants are descriptive metadata only; they do not grant record access or send invitations.
create table private.workspace_meeting_participants (
  organization_id uuid not null,
  meeting_id uuid not null,
  user_id uuid not null,
  primary key(organization_id,meeting_id,user_id),
  foreign key(organization_id,meeting_id) references public.activities(organization_id,id) on delete cascade,
  foreign key(organization_id,user_id) references public.organization_memberships(organization_id,user_id) on delete cascade
);
alter table private.workspace_meeting_participants enable row level security;
revoke all on private.workspace_meeting_participants from public,anon,authenticated,service_role;

create table private.workspace_meeting_participant_fence (
  organization_id uuid not null,
  meeting_id uuid not null,
  generation bigint not null,
  primary key(organization_id,meeting_id),
  foreign key(organization_id,meeting_id) references public.activities(organization_id,id) on delete cascade
);
alter table private.workspace_meeting_participant_fence enable row level security;
revoke all on private.workspace_meeting_participant_fence from public,anon,authenticated,service_role;
create function public.workspace_meeting_participants(p_org uuid,p_meeting uuid,p_operation text,p_user uuid default null,p_search text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_owner uuid; v_edit boolean; v_rows jsonb; changed integer;
begin
  if private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'calendar','calendar.read',false) is not true
    or private.crm_allowed(p_org,'activities','activities.read',false) is not true
    or exists(select 1 from unnest(array['id','type','status','owner_id','participants']) f(name)
       where private.workspace_field_visible(p_org,'activity',f.name) is not true)
    or private.workspace_field_visible(p_org,'profile','full_name') is not true
    or private.workspace_field_visible(p_org,'employee','full_name') is not true
  then perform private.forbid(); end if;

  if p_operation in ('add','remove') then
    select a.owner_id, a.status in ('open','in_progress') and private.crm_can(p_org,'activities','activities.update',a.owner_id,true)
      into v_owner,v_edit from public.activities a
      where a.organization_id=p_org and a.id=p_meeting and a.type='meeting' and a.deleted_at is null
        and private.crm_can(p_org,'calendar','calendar.read',a.owner_id,false)
        and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      for update;
  else
    select a.owner_id, a.status in ('open','in_progress') and private.crm_can(p_org,'activities','activities.update',a.owner_id,true)
      into v_owner,v_edit from public.activities a
      where a.organization_id=p_org and a.id=p_meeting and a.type='meeting' and a.deleted_at is null
        and private.crm_can(p_org,'calendar','calendar.read',a.owner_id,false)
        and private.crm_can(p_org,'activities','activities.read',a.owner_id,false);
  end if;
  if not found then perform private.forbid(); end if;

  if p_operation='list' and p_user is null and p_search is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',l.user_id,'name',l.name) order by l.name,l.user_id),'[]') into v_rows
      from (select m.user_id,btrim(p.full_name) as name
        from private.workspace_meeting_participants r
        join public.organization_memberships m on m.organization_id=r.organization_id and m.user_id=r.user_id
        join public.profiles p on p.id=m.user_id
        where r.organization_id=p_org and r.meeting_id=p_meeting and m.status='active' and m.license_key='full'
          and nullif(btrim(p.full_name),'') is not null
          and private.crm_can(p_org,'calendar','calendar.read',m.user_id,false)
          and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
        order by name,m.user_id limit 25) l;
    return jsonb_build_object('status','listed','can_edit',coalesce(v_edit,false),'rows',v_rows);
  end if;
  if v_edit is not true then perform private.forbid(); end if;
  if p_operation='search' and p_user is null then
    if char_length(btrim(coalesce(p_search,''))) not between 2 and 80 then return jsonb_build_object('status','invalid'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',l.user_id,'name',l.name) order by l.name,l.user_id),'[]') into v_rows
      from (select m.user_id,btrim(p.full_name) as name
        from public.organization_memberships m join public.profiles p on p.id=m.user_id
        where m.organization_id=p_org and m.status='active' and m.license_key='full' and m.user_id is distinct from v_owner
          and strpos(lower(btrim(p.full_name)),lower(btrim(p_search)))>0
          and private.crm_can(p_org,'calendar','calendar.read',m.user_id,false)
          and private.crm_can(p_org,'activities','activities.read',m.user_id,false)
          and not exists(select 1 from private.workspace_meeting_participants r
            where r.organization_id=p_org and r.meeting_id=p_meeting and r.user_id=m.user_id)
        order by name,m.user_id limit 20) l;
    return jsonb_build_object('status','matches','rows',v_rows);
  end if;
  if p_operation is null or p_operation not in ('add','remove') or p_user is null or p_search is not null then
    return jsonb_build_object('status','invalid');
  end if;
  if not exists(select 1 from public.organization_memberships m join public.profiles p on p.id=m.user_id
      where m.organization_id=p_org and m.user_id=p_user and m.status='active' and m.license_key='full'
        and nullif(btrim(p.full_name),'') is not null
        and private.crm_can(p_org,'calendar','calendar.read',m.user_id,false)
        and private.crm_can(p_org,'activities','activities.read',m.user_id,false)) then perform private.forbid(); end if;
  -- Serialize count-changing writes even when a caller uses a repeatable-read transaction.
  insert into private.workspace_meeting_participant_fence values(p_org,p_meeting,1)
    on conflict(organization_id,meeting_id) do update set generation=workspace_meeting_participant_fence.generation+1;
  if p_operation='add' then
    if p_user is not distinct from v_owner then return jsonb_build_object('status','invalid'); end if;
    if exists(select 1 from private.workspace_meeting_participants where organization_id=p_org and meeting_id=p_meeting and user_id=p_user) then
      return jsonb_build_object('status','saved');
    end if;
    if (select count(*) from private.workspace_meeting_participants r
      where r.organization_id=p_org and r.meeting_id=p_meeting)>=25 then
      return jsonb_build_object('status','limit');
    end if;
    insert into private.workspace_meeting_participants values(p_org,p_meeting,p_user) on conflict do nothing;
  else
    delete from private.workspace_meeting_participants where organization_id=p_org and meeting_id=p_meeting and user_id=p_user;
  end if;
  get diagnostics changed=row_count;
  if changed>0 then
    perform private.log_audit('organization',p_org,'workspace.meeting_participant.'||p_operation,'activity',p_meeting,
      'Meeting participants changed',jsonb_build_object('count',changed));
  end if;
  return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_meeting_participants(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_meeting_participants(uuid,uuid,text,uuid,text) to authenticated;