-- Separate, private own-task comments for dormant Lite workspaces.
-- Existing and future assignment grants explicitly default OFF.
alter table private.workspace_lite_assignment_grants
  add column can_use_private_comments boolean not null default false;

create table private.workspace_lite_task_comments (
  id uuid primary key,
  organization_id uuid not null,
  task_id uuid not null,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check(char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (organization_id,task_id) references public.activities(organization_id,id) on delete cascade
);
alter table private.workspace_lite_task_comments enable row level security;
revoke all on private.workspace_lite_task_comments from public,anon,authenticated,service_role;
create index workspace_lite_task_comments_recent_idx
  on private.workspace_lite_task_comments(organization_id,task_id,author_id,created_at desc,id) where deleted_at is null;

create function private.require_lite_private_task_comments(p_org uuid,p_write boolean)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_workspace_lite_tasks(p_org,p_write);
  if not exists(select 1 from private.restricted_license_runtime where singleton and enabled)
    or not exists (
      select 1 from public.organization_memberships m
      join private.workspace_lite_assignment_grants g on g.membership_id=m.id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='lite'
        and g.can_use_private_comments
    ) then perform private.forbid(); end if;
end;
$$;

create function public.workspace_lite_private_comments_enabled(p_org uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_lite_private_task_comments(p_org,false);
  return true;
exception when insufficient_privilege then return false;
end;
$$;

create function public.workspace_lite_private_task_comments(p_org uuid,p_task uuid,p_operation text,
  p_comment uuid default null,p_body text default null,p_expected timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=(select auth.uid()); v_status text; v_write boolean;
  v_comment private.workspace_lite_task_comments%rowtype; v_body text;
begin
  perform private.require_lite_private_task_comments(p_org,false);
  if p_operation='list' then
    select a.status into v_status from public.activities a where a.organization_id=p_org and a.id=p_task
      and a.type='task' and a.owner_id=v_actor and a.deleted_at is null and a.status in ('open','in_progress','completed');
    if not found then perform private.forbid(); end if;
    v_write:=false;
    if v_status in ('open','in_progress') then
      begin
        perform private.require_lite_private_task_comments(p_org,true);
        v_write:=true;
      exception when insufficient_privilege then v_write:=false;
      end;
    end if;
    return jsonb_build_object('editable',v_write,'rows',coalesce((
      select jsonb_agg(jsonb_build_object('id',c.id,'body',c.body,'created_at',c.created_at,'updated_at',c.updated_at)
        order by c.created_at desc,c.id)
      from (select x.id,x.body,x.created_at,x.updated_at from private.workspace_lite_task_comments x
        where x.organization_id=p_org and x.task_id=p_task and x.author_id=v_actor and x.deleted_at is null
        order by x.created_at desc,x.id limit 50) c
    ),'[]'));
  end if;
  if p_operation is null or p_operation not in ('add','edit','remove') or p_comment is null
    then raise exception 'Invalid private comment operation' using errcode='22023'; end if;
  perform private.require_lite_private_task_comments(p_org,true);
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  perform 1 from private.restricted_license_runtime where singleton and enabled for share nowait;
  if not found then perform private.forbid(); end if;
  perform 1 from public.organization_memberships m join private.workspace_lite_assignment_grants g on g.membership_id=m.id
    where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='lite'
      and g.can_use_private_comments and g.can_update_status for share of m,g nowait;
  if not found then perform private.forbid(); end if;
  perform 1 from public.organizations o where o.id=p_org and o.status='active' for share nowait;
  if not found then perform private.forbid(); end if;
  perform 1 from public.subscriptions s where s.organization_id=p_org and s.status in ('active','trialing','grace')
    for share nowait;
  if not found then perform private.forbid(); end if;
  perform 1 from public.activities a where a.organization_id=p_org and a.id=p_task and a.type='task'
    and a.owner_id=v_actor and a.deleted_at is null and a.status in ('open','in_progress') for update nowait;
  if not found then perform private.forbid(); end if;
  perform private.require_lite_private_task_comments(p_org,true);
  if p_operation in ('add','edit') then
    v_body:=nullif(btrim(p_body),'');
    if v_body is null or char_length(v_body)>2000 then raise exception 'Invalid private comment' using errcode='22023'; end if;
  end if;
  if p_operation='add' then
    if p_expected is not null then raise exception 'Invalid private comment' using errcode='22023'; end if;
    select * into v_comment from private.workspace_lite_task_comments c
      where c.id=p_comment and c.organization_id=p_org and c.task_id=p_task and c.author_id=v_actor;
    if found then
      if v_comment.body is distinct from v_body or v_comment.deleted_at is not null
        then raise exception 'Comment changed; refresh' using errcode='40001'; end if;
      return jsonb_build_object('id',v_comment.id);
    end if;
    insert into private.workspace_lite_task_comments(id,organization_id,task_id,author_id,body)
      values(p_comment,p_org,p_task,v_actor,v_body) on conflict(id) do nothing;
    if not found then raise exception 'Comment identifier conflict' using errcode='40001'; end if;
  else
    select * into v_comment from private.workspace_lite_task_comments c
      where c.id=p_comment and c.organization_id=p_org and c.task_id=p_task and c.author_id=v_actor and c.deleted_at is null
      for update;
    if not found then perform private.forbid(); end if;
    if p_expected is distinct from v_comment.updated_at then raise exception 'Comment changed; refresh' using errcode='40001'; end if;
    if p_operation='edit' then
      update private.workspace_lite_task_comments set body=v_body,updated_at=clock_timestamp() where id=v_comment.id;
    else
      update private.workspace_lite_task_comments set deleted_at=clock_timestamp(),updated_at=clock_timestamp() where id=v_comment.id;
    end if;
  end if;
  perform private.log_audit('organization',p_org,'lite_task.private_comment.'||p_operation,'lite_task_comment',p_comment,
    'Lite private task comment changed',jsonb_build_object('task_id',p_task));
  return jsonb_build_object('id',p_comment);
end;
$$;

revoke all on function private.require_lite_private_task_comments(uuid,boolean),
  public.workspace_lite_private_comments_enabled(uuid),public.workspace_lite_private_task_comments(uuid,uuid,text,uuid,text,timestamptz)
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_lite_private_comments_enabled(uuid),
  public.workspace_lite_private_task_comments(uuid,uuid,text,uuid,text,timestamptz) to authenticated;
