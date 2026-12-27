create function public.workspace_inbox_filter(p_org uuid, p_hide text[] default null)
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  allowed constant text[] := array['lead.captured','task.overdue'];
begin
  if actor is null or private.org_can_read(p_org) is not true
    or not exists (
      select 1 from public.organization_memberships
      where organization_id=p_org and user_id=actor and status='active'
    ) then
    perform private.forbid();
  end if;
  if p_hide is not null then
    if cardinality(p_hide)>2 or array_position(p_hide,null) is not null or not (p_hide <@ allowed) then
      raise exception 'Invalid inbox filter' using errcode='22023';
    end if;
    insert into public.notification_preferences(organization_id,user_id,type,in_app,email)
    select p_org, actor, 'workspace.inbox_filter:' || event, not (event = any(p_hide)), false
    from unnest(allowed) as event
    on conflict (organization_id,user_id,type) do update set in_app=excluded.in_app;
  end if;
  return array(
    select event from unnest(allowed) event
    join public.notification_preferences n on n.type='workspace.inbox_filter:' || event
    where n.organization_id=p_org and n.user_id=actor and not n.in_app
    order by event
  );
end;
$$;

revoke all on function public.workspace_inbox_filter(uuid,text[]) from public, anon, authenticated;
grant execute on function public.workspace_inbox_filter(uuid,text[]) to authenticated;
