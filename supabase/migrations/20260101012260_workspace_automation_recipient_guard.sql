-- Last-moment, worker-only authorization check for the exact current normalized address.
create function public.workspace_automation_recipient_current(
 p_org uuid,p_kind text,p_record uuid,p_contact uuid,p_to text
) returns boolean language plpgsql stable security definer set search_path='' as $$
declare addr text:=private.normalize_email(p_to);
begin
 if addr is null or char_length(addr)>254 or addr !~ '^[^@[:space:],<>]+@[^@[:space:],<>]+[.][^@[:space:],<>]+$'
   or private.workspace_email_is_suppressed(p_org,addr) then return false; end if;
 if p_kind='lead' then
   return p_contact is null and exists(select 1 from public.leads l where l.organization_id=p_org and l.id=p_record
      and l.deleted_at is null and l.archived_at is null and l.converted_at is null and l.email_normalized=addr)
      and not exists(select 1 from public.contacts c where c.organization_id=p_org and c.source_lead_id=p_record
        and c.deleted_at is null and c.do_not_contact);
 elsif p_kind='deal' or p_kind='quotation' then
   return exists(select 1 from public.contacts c where c.organization_id=p_org and c.id=p_contact
      and c.deleted_at is null and c.do_not_contact is false and c.email_normalized=addr)
      and ((p_kind='deal' and exists(select 1 from public.deals d where d.organization_id=p_org
        and d.id=p_record and d.deleted_at is null and d.contact_id=p_contact))
      or (p_kind='quotation' and exists(select 1 from public.quotations q where q.organization_id=p_org
        and q.id=p_record and q.deleted_at is null and q.contact_id=p_contact)));
 end if;
 return false;
end; $$;
revoke all on function public.workspace_automation_recipient_current(uuid,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_automation_recipient_current(uuid,text,uuid,uuid,text) to service_role;
