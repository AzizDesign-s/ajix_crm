-- Saved dashboard layouts accept the stacked chart type.
create or replace function private.workspace_dashboard_layout_valid(p_layout jsonb,p_ids text[]) returns boolean
language plpgsql immutable set search_path='' as $$
declare ids text[]:=private.workspace_dashboard_panel_ids(p_ids);
begin
  if private.workspace_dashboard_layout_shape_valid(p_layout) is not true then return false; end if;
  if jsonb_array_length(p_layout->'order')>cardinality(ids) or jsonb_array_length(p_layout->'hidden')>cardinality(ids)
    or not (p_layout->'order')<@to_jsonb(ids) or not (p_layout->'hidden')<@to_jsonb(ids) then return false; end if;
  if p_layout ? 'wide' and (jsonb_array_length(p_layout->'wide')>cardinality(ids) or not (p_layout->'wide')<@to_jsonb(ids)) then return false; end if;
  return not (p_layout ? 'options') or not exists(select 1 from jsonb_each(p_layout->'options') o(key,value)
    where not (o.key=any(ids)) or jsonb_typeof(o.value)<>'object' or (case when jsonb_typeof(o.value)<>'object' then true else
      o.value-array['title','chart','legend']<>'{}'::jsonb
      or (o.value ? 'title' and (jsonb_typeof(o.value->'title')<>'string' or char_length(o.value->>'title') not between 1 and 60))
      or (o.value ? 'chart' and coalesce(o.value->>'chart','') not in ('bar','stacked','line','donut','funnel','table'))
      or (o.value ? 'legend' and jsonb_typeof(o.value->'legend')<>'boolean') end));
end; $$;
revoke all on function private.workspace_dashboard_layout_valid(jsonb,text[]) from public,anon,authenticated,service_role;
