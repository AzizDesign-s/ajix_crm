create or replace function private.automation_condition_matches(p_entity jsonb, p_condition jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_field text := p_condition ->> 'field';
  v_op text := coalesce(p_condition ->> 'operator', 'eq');
  v_actual jsonb := p_entity -> v_field;
  v_expected jsonb := p_condition -> 'value';
begin
  if v_field is null or v_field not in ('owner_id', 'priority', 'score', 'status_key', 'source_key', 'estimated_value', 'value',
                                        'stage_id', 'pipeline_id', 'status', 'probability', 'total', 'type') then
    return false;
  end if;
  -- A missing or JSON-null operand never satisfies a comparison,
  -- including inequality. Only the explicit emptiness operators handle it.
  if v_op not in ('is_empty','is_not_empty') and
     ((v_actual #>> '{}') is null or (v_expected #>> '{}') is null) then
    return false;
  end if;
  return coalesce(case v_op
    when 'eq' then v_actual #>> '{}' = v_expected #>> '{}'
    when 'neq' then v_actual #>> '{}' is distinct from v_expected #>> '{}'
    when 'in' then jsonb_typeof(v_expected) = 'array' and v_expected ? (v_actual #>> '{}')
    when 'gt' then (v_actual #>> '{}')::numeric > (v_expected #>> '{}')::numeric
    when 'gte' then (v_actual #>> '{}')::numeric >= (v_expected #>> '{}')::numeric
    when 'lt' then (v_actual #>> '{}')::numeric < (v_expected #>> '{}')::numeric
    when 'lte' then (v_actual #>> '{}')::numeric <= (v_expected #>> '{}')::numeric
    when 'is_empty' then v_actual is null or v_actual = 'null'::jsonb or v_actual #>> '{}' = ''
    when 'is_not_empty' then not (v_actual is null or v_actual = 'null'::jsonb or v_actual #>> '{}' = '')
    else false
  end, false);
exception when others then
  return false;
end;
$$;


