-- The raw-record helper does not cover activities; check the activity subject's own field rule instead.
create or replace function private.record_comment_history(p_org uuid,p_entity text,p_id uuid)
returns table(id uuid,at timestamptz,subject text,body text,author_id uuid) language sql stable security definer set search_path='' as $$
 select c.id,c.created_at,a.subject,c.body,c.author_id
 from public.activities a join private.workspace_activity_comments c on c.organization_id=a.organization_id and c.activity_id=a.id and c.deleted_at is null
 where a.organization_id=p_org and a.deleted_at is null and private.has_full_workspace_membership(p_org) and private.workspace_field_visible(p_org,'activity','subject')
  and case p_entity when 'leads' then a.lead_id when 'contacts' then a.contact_id when 'companies' then a.company_id when 'deals' then a.deal_id when 'quotations' then a.quotation_id end=p_id
  and private.crm_can(p_org,'activities','activities.read',a.owner_id,false)
$$;
