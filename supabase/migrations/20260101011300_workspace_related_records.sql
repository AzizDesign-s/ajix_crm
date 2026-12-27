-- Bounded relationship summaries: re-authorize the exact parent and each child.
create function public.workspace_related_records(p_org uuid,p_parent text,p_record uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role uuid; v_super boolean; v_parent_owner uuid; v_relation text;
  v_result jsonb := '{}'::jsonb; v_rows jsonb;
begin
  if p_parent is null or p_parent not in ('contacts','companies') or p_record is null
    then perform private.forbid(); end if;
  select r.id,r.is_superuser into v_role,v_super
    from public.organization_memberships m join public.organization_roles r
      on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  if p_parent='contacts' then
    select owner_id into v_parent_owner from public.contacts where organization_id=p_org and id=p_record and deleted_at is null;
    v_relation := 'contact_id';
  else
    select owner_id into v_parent_owner from public.companies where organization_id=p_org and id=p_record and deleted_at is null;
    v_relation := 'company_id';
  end if;
  if not found or not private.crm_can(p_org,p_parent,p_parent||'.read',v_parent_owner,false)
    then perform private.forbid(); end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
     and f.entity=case p_parent when 'contacts' then 'contact' else 'company' end and f.field='id' and f.access='hidden')
     then return v_result; end if;
  if p_parent='companies' and private.crm_allowed(p_org,'contacts','contacts.read',false)
     and (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
       and f.entity='contact' and f.field in ('id',v_relation) and f.access='hidden')) then
    select coalesce(jsonb_agg(s.payload order by s.sort_col asc,s.id),'[]'::jsonb) into v_rows
      from (select r.id,r.id sort_col, jsonb_build_object('id',r.id) ||
        private.workspace_remove_hidden_projection(p_org,v_role,'contact',v_super,jsonb_build_object('full_name',r.full_name)) payload
        from public.contacts r where r.organization_id=p_org and r.deleted_at is null
        and r.company_id=p_record
        and private.crm_can(p_org,'contacts','contacts.read',r.owner_id,false)
        order by r.id limit 6) s;
    v_result := v_result || jsonb_build_object('contacts',v_rows);
  end if;
  if private.crm_allowed(p_org,'deals','deals.read',false)
     and (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
       and f.entity='deal' and f.field in ('id',v_relation) and f.access='hidden')) then
    select coalesce(jsonb_agg(s.payload order by s.sort_col desc,s.id),'[]'::jsonb) into v_rows
      from (select r.id,r.created_at sort_col, jsonb_build_object('id',r.id) ||
        private.workspace_remove_hidden_projection(p_org,v_role,'deal',v_super,jsonb_build_object('name',r.name,'status',r.status,'value',r.value,'currency',r.currency)) payload
        from public.deals r where r.organization_id=p_org and r.deleted_at is null
        and (case p_parent when 'contacts' then r.contact_id else r.company_id end)=p_record
        and private.crm_can(p_org,'deals','deals.read',r.owner_id,false)
        order by r.created_at desc,r.id limit 6) s;
    v_result := v_result || jsonb_build_object('deals',v_rows);
  end if;
  if private.crm_allowed(p_org,'quotations','quotations.read',false)
     and (v_super or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
       and f.entity='quotation' and f.field in ('id',v_relation) and f.access='hidden')) then
    select coalesce(jsonb_agg(s.payload order by s.sort_col desc,s.id),'[]'::jsonb) into v_rows
      from (select r.id,r.created_at sort_col, jsonb_build_object('id',r.id) ||
        private.workspace_remove_hidden_projection(p_org,v_role,'quotation',v_super,jsonb_build_object('quote_number',r.quote_number,'internal_status',r.internal_status)) payload
        from public.quotations r where r.organization_id=p_org and r.deleted_at is null
        and (case p_parent when 'contacts' then r.contact_id else r.company_id end)=p_record
        and private.crm_can(p_org,'quotations','quotations.read',r.owner_id,false)
        order by r.created_at desc,r.id limit 6) s;
    v_result := v_result || jsonb_build_object('quotations',v_rows);
  end if;
  return v_result;
end;
$$;
revoke all on function public.workspace_related_records(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_related_records(uuid,text,uuid) to authenticated;

