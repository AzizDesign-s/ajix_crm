-- Record actual task updates prospectively; store no free text or historical field values except typed status.
create table private.workspace_task_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  activity_id uuid not null,
  happened_at timestamptz not null default clock_timestamp(),
  changed_fields text[] not null,
  from_status text,
  to_status text,
  foreign key(organization_id,activity_id) references public.activities(organization_id,id) on delete cascade,
  check(cardinality(changed_fields) between 1 and 11),
  check((from_status is null and to_status is null) or
    (from_status in ('open','in_progress','completed','cancelled') and to_status in ('open','in_progress','completed','cancelled') and from_status<>to_status))
);
create index workspace_task_history_record_idx on private.workspace_task_history(organization_id,activity_id,happened_at desc,id desc);
alter table private.workspace_task_history enable row level security;
revoke all on private.workspace_task_history from public,anon,authenticated,service_role;

create function private.capture_workspace_task_history() returns trigger
language plpgsql security definer set search_path='' as $$
declare fields text[];
begin
  if old.type<>'task' or new.type<>'task' or old.deleted_at is not null or new.deleted_at is not null then return new; end if;
  select array_agg(f.name order by f.name) into fields from (values
    ('subject',old.subject is distinct from new.subject),
    ('description',old.description is distinct from new.description),
    ('status',old.status is distinct from new.status),
    ('priority',old.priority is distinct from new.priority),
    ('owner_id',old.owner_id is distinct from new.owner_id),
    ('due_at',old.due_at is distinct from new.due_at),
    ('start_at',old.start_at is distinct from new.start_at),
    ('end_at',old.end_at is distinct from new.end_at),
    ('completed_at',old.completed_at is distinct from new.completed_at),
    ('outcome',old.outcome is distinct from new.outcome),
    ('location',old.location is distinct from new.location)
  ) f(name,changed) where f.changed;
  if coalesce(cardinality(fields),0)=0 then return new; end if;
  insert into private.workspace_task_history(organization_id,activity_id,changed_fields,from_status,to_status)
  values(new.organization_id,new.id,fields,
    case when old.status is distinct from new.status then old.status end,
    case when old.status is distinct from new.status then new.status end);
  return new;
end; $$;
revoke all on function private.capture_workspace_task_history() from public,anon,authenticated,service_role;
create trigger workspace_task_history_update after update on public.activities
for each row execute function private.capture_workspace_task_history();

create function public.workspace_task_history(p_org uuid,p_activity uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.activities%rowtype; v_role uuid; v_super boolean; result jsonb; created timestamptz;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found or not (private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,
    jsonb_build_object('id',true,'type',true,'updated_at',true)) ?& array['id','type','updated_at']) then perform private.forbid(); end if;
  select x.* into a from public.activities x where x.organization_id=p_org and x.id=p_activity and x.deleted_at is null and x.type='task'
    and private.crm_can(p_org,'activities','activities.read',x.owner_id,false);
  if not found then perform private.forbid(); end if;
  if private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object('created_at',true))?'created_at' then created:=a.created_at; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'at',h.happened_at,'fields',h.visible_fields,
      'from_status',case when 'status'=any(h.visible_fields) then h.from_status end,
      'to_status',case when 'status'=any(h.visible_fields) then h.to_status end)
      order by h.happened_at desc,h.id desc),'[]') into result
    from (select e.*,array(select f from unnest(e.changed_fields) f
        where private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object(f,true))?f) visible_fields
      from private.workspace_task_history e
      where e.organization_id=p_org and e.activity_id=p_activity
      and exists(select 1 from unnest(e.changed_fields) f where private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object(f,true))?f)
      order by e.happened_at desc,e.id desc limit 51) h;
  return jsonb_build_object('created_at',created,'events',result);
end; $$;
revoke all on function public.workspace_task_history(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_task_history(uuid,uuid) to authenticated;
