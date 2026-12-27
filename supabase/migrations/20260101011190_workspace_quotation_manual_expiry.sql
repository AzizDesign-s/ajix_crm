-- Explicit internal expiry uses the organization's local calendar, not the worker's session date.
create function public.workspace_expire_quotation_version(p_org uuid,p_quote uuid,p_version uuid)
returns void language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype; due date; local_today date;
begin
  select * into q from public.quotations
    where id=p_quote and organization_id=p_org and deleted_at is null for update;
  if not found or not private.quotation_pricing_allowed(p_org,false)
    or not coalesce(private.crm_can(p_org,'quotations','quotations.update',q.owner_id,true),false)
    then perform private.forbid(); end if;
  if p_version is null or p_version is distinct from q.current_version_id
    or q.internal_status is distinct from 'approved' then
    perform private.fail('Choose the current approved version.'); end if;
  if q.customer_status='expired' then return; end if;
  if q.customer_status is distinct from 'sent'
    or not exists(select 1 from public.quotation_responses r where r.organization_id=p_org
        and r.quotation_id=p_quote and r.version_id=p_version and r.event='sent') then
    perform private.fail('Only sent quotations can expire.'); end if;
  select v.valid_until into due from public.quotation_versions v
    where v.organization_id=p_org and v.quotation_id=p_quote and v.id=p_version and v.is_locked and v.status='approved';
  select (statement_timestamp() at time zone coalesce(z.name,'UTC'))::date into local_today
    from public.organizations o left join pg_catalog.pg_timezone_names z on z.name=o.timezone where o.id=p_org;
  if due is null or local_today is null or due>=local_today then
    perform private.fail('The quotation is still valid or has no expiry date.'); end if;
  perform private.allow_workflow('quotation');
  update public.quotations set customer_status='expired' where organization_id=p_org and id=p_quote;
  insert into public.quotation_responses(organization_id,quotation_id,version_id,event,channel,recorded_by)
    values(p_org,p_quote,p_version,'expired','manual',(select auth.uid()));
  perform private.log_audit('organization',p_org,'quotation.expired','quotations',p_quote,null,
     jsonb_build_object('version_id',p_version,'channel','manual'));
  perform private.end_workflow('quotation');
end;
$$;
revoke all on function public.workspace_expire_quotation_version(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_expire_quotation_version(uuid,uuid,uuid) to authenticated;
