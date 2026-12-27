-- Scoped links between existing tasks. Relationship never authorizes a task read.
create table private.workspace_task_subtasks (
 organization_id uuid not null,
 parent_id uuid not null,
 child_id uuid not null,
 primary key(organization_id,child_id),
 check(parent_id<>child_id),
 foreign key(organization_id,parent_id) references public.activities(organization_id,id) on delete cascade,
 foreign key(organization_id,child_id) references public.activities(organization_id,id) on delete cascade
);
create index workspace_task_subtasks_parent_idx on private.workspace_task_subtasks(organization_id,parent_id);
create table private.workspace_task_subtask_fence (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 generation bigint not null
);
alter table private.workspace_task_subtasks enable row level security;
alter table private.workspace_task_subtask_fence enable row level security;
revoke all on private.workspace_task_subtasks,private.workspace_task_subtask_fence from public,anon,authenticated,service_role;

create function public.workspace_task_subtasks(p_org uuid,p_parent uuid,p_operation text,p_child uuid default null,p_search text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  v_role uuid; v_super boolean; v_can_edit boolean; n integer; result jsonb;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found or not (private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object('type',true,'status',true,'subject',true))
    ?& array['type','status','subject']) then perform private.forbid(); end if;
  select private.crm_can(p_org,'activities','activities.update',a.owner_id,true) and a.status in ('open','in_progress')
    into v_can_edit from public.activities a where a.organization_id=p_org and a.id=p_parent
    and a.type='task' and a.deleted_at is null and private.crm_can(p_org,'activities','activities.read',a.owner_id,false);
  if not found then perform private.forbid(); end if;
  if p_operation='list' and p_child is null and p_search is null then
    select coalesce(jsonb_agg(jsonb_build_object('id',rows.id,'subject',rows.subject,
        'removable',v_can_edit and private.crm_can(p_org,'activities','activities.update',rows.owner_id,true))
        order by rows.subject,rows.id),'[]') into result
    from (select a.id,a.subject,a.owner_id from private.workspace_task_subtasks r
      join public.activities a on a.organization_id=r.organization_id and a.id=r.child_id
      where r.organization_id=p_org and r.parent_id=p_parent and a.deleted_at is null and a.type='task'
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      order by a.subject,a.id limit 20) rows;
    return jsonb_build_object('status','listed','can_edit',v_can_edit,'rows',result);
  end if;
  if not coalesce(v_can_edit,false) then perform private.forbid(); end if;
  if p_operation='search' and p_child is null then
    if char_length(btrim(coalesce(p_search,''))) not between 2 and 80 then return jsonb_build_object('status','invalid'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',rows.id,'subject',rows.subject) order by rows.subject,rows.id),'[]') into result
    from (select a.id,a.subject from public.activities a
      where a.organization_id=p_org and a.id<>p_parent and a.deleted_at is null and a.type='task'
        and a.status in ('open','in_progress') and strpos(lower(a.subject),lower(btrim(p_search)))>0
        and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
        and private.crm_can(p_org,'activities','activities.update',a.owner_id,true)
        and not exists(select 1 from private.workspace_task_subtasks r where r.organization_id=p_org and (
          r.child_id=a.id or r.parent_id=a.id or r.child_id=p_parent))
      order by a.subject,a.id limit 20) rows;
    return jsonb_build_object('status','matches','rows',result);
  end if;
  if p_operation is null or p_operation not in ('link','unlink') or p_child is null or p_child=p_parent or p_search is not null then
    return jsonb_build_object('status','invalid');
  end if;
  -- Stable task lock order, then a versioned per-workspace write fence. A stale
  -- REPEATABLE READ transaction must fail rather than build a second level.
  perform 1 from public.activities a where a.organization_id=p_org and a.id in (p_parent,p_child)
    and a.deleted_at is null and a.type='task' and (p_operation='unlink' or a.status in ('open','in_progress'))
    and (a.id<>p_parent or a.status in ('open','in_progress'))
    and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
    and private.crm_can(p_org,'activities','activities.update',a.owner_id,true)
    order by a.id for update;
  get diagnostics n=row_count;
  if n<>2 then perform private.forbid(); end if;
  insert into private.workspace_task_subtask_fence as f(organization_id,generation) values(p_org,1)
  on conflict(organization_id) do update set generation=f.generation+1;
  if p_operation='link' then
    if exists(select 1 from private.workspace_task_subtasks r where r.organization_id=p_org and r.parent_id=p_parent and r.child_id=p_child)
      then return jsonb_build_object('status','saved'); end if;
    if exists(select 1 from private.workspace_task_subtasks r where r.organization_id=p_org and
      (r.child_id in(p_parent,p_child) or r.parent_id=p_child))
      or (select count(*) from private.workspace_task_subtasks r where r.organization_id=p_org and r.parent_id=p_parent)>=20 then
      return jsonb_build_object('status','conflict');
    end if;
    insert into private.workspace_task_subtasks values(p_org,p_parent,p_child);
  else
    delete from private.workspace_task_subtasks where organization_id=p_org and parent_id=p_parent and child_id=p_child;
    if not found then return jsonb_build_object('status','saved'); end if;
  end if;
  perform private.log_audit('organization',p_org,'workspace.task_subtask.'||p_operation,'activity',p_parent,
    'Task relationship changed',jsonb_build_object('child_id',p_child));
  return jsonb_build_object('status','saved');
end;
$$;
revoke all on function public.workspace_task_subtasks(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_task_subtasks(uuid,uuid,text,uuid,text) to authenticated;