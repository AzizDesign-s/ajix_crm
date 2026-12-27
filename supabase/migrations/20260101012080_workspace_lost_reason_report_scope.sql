-- The Won/Lost report groups by the actual, potentially sensitive loss reason.
-- This gate also covers direct PostgREST requests, not only the page or CSV route.
create or replace function public.crm_report(p_org uuid,p_report text,p_from timestamptz,p_to timestamptz,p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if p_report='quotations' and not private.quotation_pricing_allowed(p_org,false) then
    perform private.forbid('Your role cannot view this quotation report.');
  end if;
  if p_report='won_lost' and private.workspace_field_visible(p_org,'deal','lost_reason') is not true then
    perform private.forbid('Your role cannot view this report.');
  end if;
  return private.crm_report(p_org,p_report,p_from,p_to,p_filters);
end;
$$;
