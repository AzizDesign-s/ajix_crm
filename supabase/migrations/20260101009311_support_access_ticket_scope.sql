-- Keep support access requests and optional linked tickets in the same organization.
create or replace function public.request_support_access(p_org uuid, p_ticket uuid, p_reason text, p_modules text[], p_hours int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
begin
  if not private.has_platform_permission('support.access_customer_data') then perform private.forbid(); end if;
  -- Organization-level requests remain valid; ticket-linked requests must belong to that organization.
  if p_ticket is not null then
    perform 1 from public.support_tickets
    where id = p_ticket and organization_id = p_org
    for share;
    if not found then perform private.fail('Select a ticket for this organization.'); end if;
  end if;
  insert into public.support_access_grants (organization_id, ticket_id, requested_by, reason, module_scope, duration_hours)
  values (p_org, p_ticket, (select auth.uid()), btrim(p_reason), p_modules, p_hours)
  returning id into v_id;
  select coalesce(full_name, email::text) into v_name from public.profiles where id = (select auth.uid());
  perform private.notify_permission_holders(p_org, 'settings.manage', null, 'support.access_requested',
    'AJIX Support requests temporary access', coalesce(v_name, 'Support') || ': ' || btrim(p_reason), '/app/settings/support-access');
  perform private.log_audit('platform', p_org, 'support_access.requested', 'support_access_grants', v_id, p_reason,
    jsonb_build_object('modules', p_modules, 'hours', p_hours));
  return v_id;
end;
$$;
