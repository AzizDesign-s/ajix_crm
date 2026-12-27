-- Activity comments never grant access to their parent. Body text stays out of
-- audit events, and older or deactivated authors retain historical attribution.
create table private.workspace_activity_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  activity_id uuid not null,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check(char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key(organization_id,activity_id) references public.activities(organization_id,id) on delete cascade
);
create index workspace_activity_comments_recent_idx on private.workspace_activity_comments(organization_id,activity_id,created_at desc,id) where deleted_at is null;
alter table private.workspace_activity_comments enable row level security;
revoke all on private.workspace_activity_comments from public,anon,authenticated;

create function public.workspace_activity_comments(p_org uuid,p_activity uuid,p_operation text,p_comment uuid default null,p_body text default null,p_expected timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_owner uuid; v_editor boolean; v_row private.workspace_activity_comments%rowtype; v_id uuid; v_body text;
begin
  if actor is null or not private.has_full_workspace_membership(p_org) then perform private.forbid(); end if;
  select a.owner_id into v_owner from public.activities a where a.organization_id=p_org and a.id=p_activity and a.deleted_at is null
    and private.crm_can(p_org,'activities','activities.read',a.owner_id,false);
  if not found then perform private.forbid(); end if;
  v_editor:=private.crm_can(p_org,'activities','activities.update',v_owner,true);
  if p_operation='list' then
    return jsonb_build_object('editable',v_editor,'rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id,'author_id',c.author_id,'body',c.body,'created_at',c.created_at,'updated_at',c.updated_at,
      'mine',coalesce(c.author_id=actor,false)) order by c.created_at desc,c.id)
      from (select * from private.workspace_activity_comments x where x.organization_id=p_org and x.activity_id=p_activity and x.deleted_at is null order by x.created_at desc,x.id limit 50) c),'[]'));
  end if;
  -- Recheck parent after locking against reassignment/deletion and prevent comments
  -- from being edited after the caller loses organization or record access.
  select a.owner_id into v_owner from public.activities a where a.organization_id=p_org and a.id=p_activity and a.deleted_at is null
    and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
    and private.crm_can(p_org,'activities','activities.update',a.owner_id,true) for update;
  if not found then perform private.forbid(); end if;
  if p_operation in ('add','edit') then
    v_body:=nullif(btrim(p_body),'');
    if v_body is null or char_length(v_body)>2000 then perform private.fail('Invalid comment'); end if;
  end if;
  if p_operation='add' then
    if p_comment is null or p_expected is not null then perform private.fail('Invalid comment'); end if;
    select * into v_row from private.workspace_activity_comments c where c.id=p_comment and c.organization_id=p_org and c.activity_id=p_activity and c.author_id=actor;
    if found then
      if v_row.body is distinct from v_body or v_row.deleted_at is not null then raise exception 'Comment changed; refresh' using errcode='40001'; end if;
      return jsonb_build_object('id',v_row.id);
    end if;
    insert into private.workspace_activity_comments(id,organization_id,activity_id,author_id,body) values(p_comment,p_org,p_activity,actor,v_body) returning id into v_id;
  elsif p_operation in ('edit','remove') then
    select * into v_row from private.workspace_activity_comments c where c.organization_id=p_org and c.activity_id=p_activity and c.id=p_comment and c.author_id=actor and c.deleted_at is null for update;
    if not found then perform private.forbid(); end if;
    if p_expected is distinct from v_row.updated_at then raise exception 'Comment changed; refresh' using errcode='40001'; end if;
    v_id:=v_row.id;
    if p_operation='edit' then update private.workspace_activity_comments set body=v_body,updated_at=clock_timestamp() where id=v_id;
    else update private.workspace_activity_comments set deleted_at=clock_timestamp(),updated_at=clock_timestamp() where id=v_id; end if;
  else perform private.fail('Invalid comment operation');
  end if;
  perform private.log_audit('organization',p_org,'workspace.activity_comment.'||p_operation,'activity_comment',v_id,'Activity comment changed',jsonb_build_object('activity_id',p_activity));
  return jsonb_build_object('id',v_id);
end;$$;
revoke all on function public.workspace_activity_comments(uuid,uuid,text,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.workspace_activity_comments(uuid,uuid,text,uuid,text,timestamptz) to authenticated;
