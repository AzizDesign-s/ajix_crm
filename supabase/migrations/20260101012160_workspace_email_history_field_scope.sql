-- Preserve communication.read and all linked parent scopes, then protect rendered values.
-- Historical messages have no per-token lineage, so do not return partial linked log content.
create function private.workspace_email_log_company_visible(p_org uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_id is null or (
    private.crm_parent_access(p_org,'company',p_id,false)
    and private.workspace_field_visible(p_org,'company','id')
    and private.workspace_field_visible(p_org,'company','name')
  );
$$;
revoke all on function private.workspace_email_log_company_visible(uuid,uuid) from public,anon,authenticated,service_role;

create function private.workspace_email_log_contact_visible(p_org uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_id is null or (
    private.crm_parent_access(p_org,'contact',p_id,false)
    and private.workspace_email_field_set_visible(p_org,'contact')
    and exists(select 1 from public.contacts c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null
      and (c.company_id is null or (
        private.workspace_field_visible(p_org,'contact','company_id')
        and private.workspace_email_log_company_visible(p_org,c.company_id)
      )))
  );
$$;
revoke all on function private.workspace_email_log_contact_visible(uuid,uuid) from public,anon,authenticated,service_role;

create function private.workspace_email_log_visible(p_org uuid,p_lead uuid,p_contact uuid,p_deal uuid,p_quote uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and p_org is not null
    and private.crm_allowed(p_org,'communication','communication.read',false)
    and (p_lead is null or (
      private.crm_parent_access(p_org,'lead',p_lead,false)
      and private.workspace_email_field_set_visible(p_org,'lead')
      and private.workspace_field_visible(p_org,'lead','company_name')
    ))
    and private.workspace_email_log_contact_visible(p_org,p_contact)
    and (p_deal is null or (
      private.crm_parent_access(p_org,'deal',p_deal,false)
      and private.workspace_raw_crm_allowed(p_org,'deal')
    ))
    and (p_quote is null or (
      private.crm_parent_access(p_org,'quotation',p_quote,false)
      and private.workspace_field_visible(p_org,'quotation','id')
      and private.workspace_field_visible(p_org,'quotation','title')
      and private.workspace_field_visible(p_org,'quotation','quote_number')
      and private.workspace_field_visible(p_org,'quotation','internal_notes')
      and private.workspace_field_visible(p_org,'quotation','customer_notes')
      and private.workspace_field_visible(p_org,'quotation','contact_id')
      and private.workspace_field_visible(p_org,'quotation','company_id')
      and exists(select 1 from public.quotations q where q.organization_id=p_org and q.id=p_quote and q.deleted_at is null
        and private.workspace_email_log_contact_visible(p_org,q.contact_id)
        and private.workspace_email_log_company_visible(p_org,q.company_id))
    ));
$$;
revoke all on function private.workspace_email_log_visible(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.workspace_email_log_visible(uuid,uuid,uuid,uuid,uuid) to authenticated;

alter policy email_parent_scope on public.email_logs using (
  private.workspace_email_log_visible(organization_id,lead_id,contact_id,deal_id,quotation_id)
);

-- Fixed Communication view; never grant raw provider error/preview/recipient columns.
create function public.workspace_email_history(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or private.crm_allowed(p_org,'communication','communication.read',false) is not true
    then perform private.forbid(); end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc) from (
      select e.id,e.to_email,e.subject,e.status,e.created_at,e.sent_by
      from public.email_logs e where e.organization_id=p_org and
        private.workspace_email_log_visible(p_org,e.lead_id,e.contact_id,e.deal_id,e.quotation_id)
      order by e.created_at desc,e.id desc limit 100
    ) x
  ),'[]'::jsonb);
end; $$;
revoke all on function public.workspace_email_history(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_email_history(uuid) to authenticated;
