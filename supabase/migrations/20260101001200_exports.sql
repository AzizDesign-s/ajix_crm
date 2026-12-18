-- AJIX CRM — 1200 Export auditing and organization data helpers.

create or replace function public.log_data_export(p_org uuid, p_entity text, p_rows int, p_filters jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_org_member(p_org) then
    perform private.forbid();
  end if;
  if p_entity not in ('leads', 'contacts', 'companies', 'deals', 'products', 'report') then
    perform private.fail('Unknown export.');
  end if;
  perform private.log_audit('organization', p_org, 'data.exported', p_entity, null,
    p_rows || ' rows', jsonb_build_object('filters', coalesce(p_filters, '{}'::jsonb) - 'page' - 'size'));
end;
$$;

revoke execute on function public.log_data_export(uuid, text, int, jsonb) from public, anon;
grant execute on function public.log_data_export(uuid, text, int, jsonb) to authenticated;
