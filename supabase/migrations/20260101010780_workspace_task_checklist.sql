-- Checklist items inherit authorization solely from their parent task.
-- No assignee, independent record ownership, nested task tree or workflow side effects.
create table private.workspace_task_checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.activities(id) on delete cascade,
  ordinal smallint not null check (ordinal between 1 and 50),
  unique(task_id,ordinal),
  label text not null check (char_length(btrim(label)) between 1 and 180),
  completed boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index workspace_task_checklist_task_order on private.workspace_task_checklist_items(task_id,created_at,id);
alter table private.workspace_task_checklist_items enable row level security;
revoke all on private.workspace_task_checklist_items from public,anon,authenticated;

create function public.read_workspace_task_checklist(p_org uuid,p_task uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_owner uuid; v_status text;
begin
  select a.owner_id,a.status into v_owner,v_status from public.activities a
    where a.id=p_task and a.organization_id=p_org and a.type='task' and a.deleted_at is null;
  if not found or not private.crm_can(p_org,'activities','activities.read',v_owner,false)
    then perform private.forbid(); end if;
  return jsonb_build_object(
    'editable',v_status in ('open','in_progress') and private.crm_can(p_org,'activities','activities.update',v_owner,true),
    'items',coalesce((
      select jsonb_agg(jsonb_build_object('id',i.id,'label',i.label,'completed',i.completed) order by i.ordinal)
      from private.workspace_task_checklist_items i where i.task_id=p_task
    ),'[]'::jsonb)
  );
end;
$$;

create function public.update_workspace_task_checklist(p_org uuid,p_task uuid,p_item uuid,p_label text,p_completed boolean)
returns uuid language plpgsql volatile security definer set search_path=''
as $$
declare v_owner uuid; v_status text; v_id uuid; v_slot int;
begin
  -- Lock the task rather than granting any independent child authority.
  select a.owner_id,a.status into v_owner,v_status from public.activities a
    where a.id=p_task and a.organization_id=p_org and a.type='task' and a.deleted_at is null
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
      and private.crm_can(p_org,'activities','activities.update',a.owner_id,true)
    for update;
  if not found or v_status not in ('open','in_progress') then perform private.forbid(); end if;
  if p_item is null then
    if p_label is null or char_length(btrim(p_label)) not between 1 and 180 or p_completed is not null
      then raise exception 'Invalid checklist item' using errcode='22023'; end if;
    select coalesce(max(i.ordinal),0)+1 into v_slot from private.workspace_task_checklist_items i where i.task_id=p_task;
    if v_slot>50
      then perform private.fail('This task already has 50 checklist items.'); end if;
    insert into private.workspace_task_checklist_items(task_id,ordinal,label,created_by)
      values(p_task,v_slot,btrim(p_label),(select auth.uid())) returning id into v_id;
  else
    if p_label is not null or p_completed is null then raise exception 'Invalid checklist update' using errcode='22023'; end if;
    update private.workspace_task_checklist_items i set completed=p_completed
      where i.task_id=p_task and i.id=p_item and i.completed is distinct from p_completed returning i.id into v_id;
    if not found then
      if not exists(select 1 from private.workspace_task_checklist_items where task_id=p_task and id=p_item)
        then perform private.forbid(); end if;
      return p_item;
    end if;
  end if;
  perform private.log_audit('organization',p_org,
    case when p_item is null then 'task.checklist_item_added'
      when p_completed then 'task.checklist_item_completed' else 'task.checklist_item_reopened' end,
    'activities',p_task,'Task checklist updated',jsonb_build_object('item_id',v_id));
  return v_id;
end;
$$;
revoke all on function public.read_workspace_task_checklist(uuid,uuid),
  public.update_workspace_task_checklist(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.read_workspace_task_checklist(uuid,uuid),
  public.update_workspace_task_checklist(uuid,uuid,uuid,text,boolean) to authenticated;
