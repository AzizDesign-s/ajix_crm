-- An activity may remain visible even when its linked CRM record is not.
-- Accept activity ids only, then authorize both ends before returning a link.
create function public.workspace_activity_labels(p_org uuid,p_activity_ids uuid[])
returns table(activity_id uuid,kind text,record_id uuid,label text)
language plpgsql stable security definer set search_path = '' as $$
declare v_role uuid; v_super boolean;
begin
  if coalesce(cardinality(p_activity_ids),0)>100 then
    raise exception 'At most 100 activity ids are allowed' using errcode='22023';
  end if;
  if (select auth.uid()) is null or not private.crm_allowed(p_org,'activities','activities.read',false)
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super
    from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;

  return query
    select a.id,p.entity,p.id,
      private.workspace_remove_hidden_projection(p_org,v_role,p.field_entity,v_super,p.payload)->>p.label_key
    from public.activities a
    cross join lateral (
      select 'deals'::text entity,'deal'::text field_entity,d.id,'name'::text label_key,jsonb_build_object('name',d.name) payload
      from public.deals d where d.organization_id=p_org and d.id=a.deal_id and d.deleted_at is null
        and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
      union all
      select 'leads','lead',l.id,'full_name',jsonb_build_object('full_name',l.full_name)
      from public.leads l where l.organization_id=p_org and l.id=a.lead_id and l.deleted_at is null and a.deal_id is null
        and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)
      union all
      select 'contacts','contact',c.id,'full_name',jsonb_build_object('full_name',c.full_name)
      from public.contacts c where c.organization_id=p_org and c.id=a.contact_id and c.deleted_at is null
        and a.deal_id is null and a.lead_id is null and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false)
      union all
      select 'companies','company',c.id,'name',jsonb_build_object('name',c.name)
      from public.companies c where c.organization_id=p_org and c.id=a.company_id and c.deleted_at is null
        and a.deal_id is null and a.lead_id is null and a.contact_id is null
        and private.crm_can(p_org,'companies','companies.read',c.owner_id,false)
      union all
      -- Preserve the generic localized quotation label instead of adding quote text.
      select 'quotations','quotation',q.id,'title','{}'::jsonb
      from public.quotations q where q.organization_id=p_org and q.id=a.quotation_id and q.deleted_at is null
        and a.deal_id is null and a.lead_id is null and a.contact_id is null and a.company_id is null
        and private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false)
    ) p
    where a.organization_id=p_org and a.deleted_at is null and a.id=any(p_activity_ids)
      and private.crm_can(p_org,'activities','activities.read',a.owner_id,false);
end;
$$;
revoke all on function public.workspace_activity_labels(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.workspace_activity_labels(uuid,uuid[]) to authenticated;
