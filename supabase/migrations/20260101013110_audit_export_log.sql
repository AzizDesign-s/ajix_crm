-- An audit log download is itself recorded, and needs both permissions.
create function public.workspace_log_audit_export(p_org uuid,p_rows integer,p_filters jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.crm_allowed(p_org,'settings','audit.read',false) is not true
  or private.crm_allowed(p_org,'reports','reports.export',false) is not true then perform private.forbid(); end if;
 if p_rows is null or p_rows not between 0 and 5000 or jsonb_typeof(p_filters) is distinct from 'object' or octet_length(p_filters::text)>2000
  then raise exception 'Invalid audit export' using errcode='22023'; end if;
 perform private.log_audit('organization',p_org,'data.exported','audit_log',null,p_rows||' rows',jsonb_build_object('filters',p_filters));
end; $$;
revoke all on function public.workspace_log_audit_export(uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_log_audit_export(uuid,integer,jsonb) to authenticated;
