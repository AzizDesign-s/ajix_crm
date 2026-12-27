-- Backwards-compatible full-width panel preference; stores no data or access rights.
create or replace function public.workspace_dashboard_preference(
  p_org uuid, p_operation text, p_layout jsonb default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  ids constant text[] := array[
    'lead-metrics','deal-metrics','quote-metrics','activity-metrics','pipeline','agenda',
    'lead-status','lead-sources','leaderboard','won-trend','recent'
  ];
  result jsonb;
begin
  if actor is null or private.org_can_read(p_org) is not true
    or not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = p_org and m.user_id = actor and m.status = 'active'
    ) then
    perform private.forbid();
  end if;
  case p_operation
    when 'read' then
      select layout into result from private.workspace_dashboard_preferences
      where organization_id = p_org and user_id = actor;
    when 'clear' then
      delete from private.workspace_dashboard_preferences
      where organization_id = p_org and user_id = actor;
    when 'save' then
      if p_layout is null or octet_length(p_layout::text) > 1024 or jsonb_typeof(p_layout) <> 'object' then
        raise exception 'Invalid dashboard layout' using errcode = '22023';
      end if;
      if (p_layout - array['order','hidden','wide']) <> '{}'::jsonb
        or not (p_layout ?& array['order','hidden'])
        or jsonb_typeof(p_layout->'order') <> 'array'
        or jsonb_typeof(p_layout->'hidden') <> 'array'
        or (p_layout ? 'wide' and jsonb_typeof(p_layout->'wide') <> 'array') then
        raise exception 'Invalid dashboard layout' using errcode = '22023';
      end if;
      if jsonb_array_length(p_layout->'order') > cardinality(ids)
        or jsonb_array_length(p_layout->'hidden') > cardinality(ids)
        or not ((p_layout->'order') <@ to_jsonb(ids))
        or not ((p_layout->'hidden') <@ to_jsonb(ids))
        or (p_layout ? 'wide' and (jsonb_array_length(p_layout->'wide') > cardinality(ids)
          or not ((p_layout->'wide') <@ to_jsonb(ids)))) then
        raise exception 'Invalid dashboard widgets' using errcode = '22023';
      end if;
      insert into private.workspace_dashboard_preferences (organization_id,user_id,layout)
      values (p_org, actor, p_layout)
      on conflict (organization_id,user_id) do update set layout = excluded.layout;
      result := p_layout;
    else
      raise exception 'Invalid operation' using errcode = '22023';
  end case;
  return coalesce(result,'null'::jsonb);
end;
$$;

revoke all on function public.workspace_dashboard_preference(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.workspace_dashboard_preference(uuid,text,jsonb) to authenticated;
