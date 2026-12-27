-- A fixed count-only projection over the existing row-scoped reporting engine.
create function public.preview_workspace_custom_report(p_org uuid,p_dataset text,p_metrics text[],p_start date,p_end date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare report_key text; available text[]; source jsonb;
begin
  if not coalesce(private.crm_allowed(p_org,'reports','reports.read',false),false) then perform private.forbid(); end if;
  if p_start is null or p_end is null or p_start not between date '0001-01-01' and date '9999-12-31'
    or p_end not between p_start and date '9999-12-31' or p_end-p_start not between 0 and 364
    or p_metrics is null or cardinality(p_metrics) not between 1 and 3 then
    raise exception 'Invalid custom report definition' using errcode='22023'; end if;
  if p_dataset='leads' then
    report_key:='leads_by_status'; available:=array['count'];
    if not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false)
      or not private.workspace_field_visible(p_org,'lead','status_id')
      or not private.workspace_field_visible(p_org,'lead','created_at') then perform private.forbid(); end if;
  elsif p_dataset='activities' then
    report_key:='activities'; available:=array['total','completed','overdue'];
    if not coalesce(private.crm_allowed(p_org,'activities','activities.read',false),false)
      or not private.workspace_field_visible(p_org,'activity','type')
      or not private.workspace_field_visible(p_org,'activity','created_at')
      or (p_metrics && array['completed','overdue'] and not private.workspace_field_visible(p_org,'activity','status'))
      or ('overdue'=any(p_metrics) and not private.workspace_field_visible(p_org,'activity','due_at')) then perform private.forbid(); end if;
  else
    raise exception 'Invalid custom report dataset' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_metrics) k(value) where k.value is null or not (k.value=any(available)))
    or cardinality(p_metrics)<>(select count(distinct k.value) from unnest(p_metrics) k(value))
    then raise exception 'Invalid custom report metrics' using errcode='22023'; end if;
  source:=public.crm_report(p_org,report_key,(p_start::timestamp at time zone 'UTC'),
    ((p_end+1)::timestamp at time zone 'UTC')-interval '1 microsecond','{}'::jsonb)->'rows';
  if source is null or jsonb_typeof(source)<>'array' then return null; end if;
  return jsonb_build_object('truncated',jsonb_array_length(source)>50,'rows',coalesce((
    select jsonb_agg(jsonb_build_object('label',a.row->>'label','values',(
      select jsonb_object_agg(k.value,a.row->k.value) from unnest(p_metrics) k(value))) order by a.ord)
    from (select row,ord from jsonb_array_elements(source) with ordinality j(row,ord) limit 50) a
  ),'[]'::jsonb));
end;
$$;
revoke all on function public.preview_workspace_custom_report(uuid,text,text[],date,date) from public,anon,authenticated,service_role;
grant execute on function public.preview_workspace_custom_report(uuid,text,text[],date,date) to authenticated;
