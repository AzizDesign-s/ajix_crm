-- Related records use explicit parent authorization, not a raw table SELECT.
-- This preserves authorized notes/attachments when the parent has protected fields.
create function private.crm_parent_access(p_org uuid,p_entity text,p_id uuid,p_write boolean default false)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_org uuid; v_owner uuid; v_module text;
begin
 case p_entity
  when 'lead' then v_module:='leads'; select organization_id,owner_id into v_org,v_owner from public.leads where id=p_id and deleted_at is null;
  when 'contact' then v_module:='contacts'; select organization_id,owner_id into v_org,v_owner from public.contacts where id=p_id and deleted_at is null;
  when 'company' then v_module:='companies'; select organization_id,owner_id into v_org,v_owner from public.companies where id=p_id and deleted_at is null;
  when 'deal' then v_module:='deals'; select organization_id,owner_id into v_org,v_owner from public.deals where id=p_id and deleted_at is null;
  when 'quotation' then v_module:='quotations'; select organization_id,owner_id into v_org,v_owner from public.quotations where id=p_id and deleted_at is null;
  when 'product' then v_module:='products'; select organization_id,owner_id into v_org,v_owner from public.products where id=p_id and deleted_at is null;
  else return false;
 end case;
 if v_org is null or (p_org is not null and p_org is distinct from v_org) then return false; end if;
 if p_entity='quotation' and not private.quotation_raw_visible(v_org) then return false; end if;
 if p_write then return private.crm_can(v_org,v_module,v_module||'.read',v_owner,false) and private.crm_can(v_org,v_module,v_module||'.update',v_owner,true); end if;
 return private.crm_can(v_org,v_module,v_module||'.read',v_owner,false)
  or (p_entity='quotation' and private.crm_can(v_org,v_module,'quotations.approve',v_owner,false))
  or private.has_support_access(v_org,v_module);
end; $$;
revoke all on function private.crm_parent_access(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.crm_parent_access(uuid,text,uuid,boolean) to authenticated;

create or replace function private.parent_visible(p_lead uuid,p_contact uuid,p_company uuid,p_deal uuid,p_quotation uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select num_nonnulls(p_lead,p_contact,p_company,p_deal,p_quotation)=1 and
  (case
   when p_lead is not null then private.crm_parent_access(null,'lead',p_lead,false)
   when p_contact is not null then private.crm_parent_access(null,'contact',p_contact,false)
   when p_company is not null then private.crm_parent_access(null,'company',p_company,false)
   when p_deal is not null then private.crm_parent_access(null,'deal',p_deal,false)
   when p_quotation is not null then private.crm_parent_access(null,'quotation',p_quotation,false)
   else false end);
$$;
revoke all on function private.parent_visible(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.parent_visible(uuid,uuid,uuid,uuid,uuid) to authenticated;

alter policy attachments_select on public.attachments using (private.org_can_read(organization_id)
 and (private.parent_visible(lead_id,contact_id,company_id,deal_id,quotation_id)
 or (product_id is not null and private.crm_parent_access(organization_id,'product',product_id,false))));
alter policy attachments_insert on public.attachments with check (private.org_can_write(organization_id) and owner_id=(select auth.uid())
 and case
  when lead_id is not null then private.crm_parent_access(organization_id,'lead',lead_id,true) and storage_path like organization_id::text||'/lead/'||lead_id::text||'/%'
  when contact_id is not null then private.crm_parent_access(organization_id,'contact',contact_id,true) and storage_path like organization_id::text||'/contact/'||contact_id::text||'/%'
  when company_id is not null then private.crm_parent_access(organization_id,'company',company_id,true) and storage_path like organization_id::text||'/company/'||company_id::text||'/%'
  when deal_id is not null then private.crm_parent_access(organization_id,'deal',deal_id,true) and storage_path like organization_id::text||'/deal/'||deal_id::text||'/%'
  when quotation_id is not null then private.crm_parent_access(organization_id,'quotation',quotation_id,true) and storage_path like organization_id::text||'/quotation/'||quotation_id::text||'/%'
  when product_id is not null then private.crm_parent_access(organization_id,'product',product_id,true) and storage_path like organization_id::text||'/product/'||product_id::text||'/%'
  else false end);
alter policy deal_stage_history_select on public.deal_stage_history using(private.crm_parent_access(organization_id,'deal',deal_id,false));

grant select(id,organization_id,body,is_pinned,lead_id,contact_id,company_id,deal_id,quotation_id,owner_id,created_at,updated_at,deleted_at)
 on public.notes to authenticated;
grant insert(organization_id,body,lead_id,contact_id,company_id,deal_id,quotation_id,owner_id),update(body,is_pinned,deleted_at)
 on public.notes to authenticated;
grant select(id,organization_id,storage_path,file_name,mime_type,size_bytes,lead_id,contact_id,company_id,deal_id,quotation_id,product_id,owner_id,created_at,deleted_at)
 on public.attachments to authenticated;
grant insert(organization_id,storage_path,file_name,mime_type,size_bytes,lead_id,contact_id,company_id,deal_id,quotation_id,product_id,owner_id),update(deleted_at)
 on public.attachments to authenticated;
grant select(id,organization_id,deal_id,changed_at,to_status,from_stage_id,to_stage_id,changed_by) on public.deal_stage_history to authenticated;

-- Linked email logs remain subject to communication permission and every referenced parent.
create policy email_parent_scope on public.email_logs as restrictive for select to authenticated using (
 (lead_id is null or private.crm_parent_access(organization_id,'lead',lead_id,false))
 and (contact_id is null or private.crm_parent_access(organization_id,'contact',contact_id,false))
 and (deal_id is null or private.crm_parent_access(organization_id,'deal',deal_id,false))
 and (quotation_id is null or private.crm_parent_access(organization_id,'quotation',quotation_id,false)));
grant select(id,organization_id,created_at,status,subject,body_preview,sent_by,lead_id,contact_id,deal_id,quotation_id)
 on public.email_logs to authenticated;

-- Signed upload authorizes the exact selected workspace/record, never only the folder prefix.
create function public.workspace_can_attach(p_org uuid,p_entity text,p_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select private.crm_parent_access(p_org,p_entity,p_id,true);
$$;
revoke all on function public.workspace_can_attach(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_can_attach(uuid,text,uuid) to authenticated;
alter policy crm_files_insert on storage.objects with check (
 bucket_id='crm-files' and private.org_can_write(private.try_uuid((storage.foldername(name))[1]))
 and private.crm_parent_access(private.try_uuid((storage.foldername(name))[1]),(storage.foldername(name))[2],
 private.try_uuid((storage.foldername(name))[3]),true));

