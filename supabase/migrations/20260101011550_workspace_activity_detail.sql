-- Exact, read-only activity projection; relationships appear only when the
-- caller can open the linked record and see its authoritative label.
create function public.workspace_activity_detail(p_org uuid,p_activity uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.activities%rowtype; v_role uuid; v_super boolean; v_fields jsonb; v_links jsonb;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  select x.* into a from public.activities x where x.organization_id=p_org and x.id=p_activity and x.deleted_at is null
    and private.crm_can(p_org,'activities','activities.read',x.owner_id,false);
  if not found then perform private.forbid(); end if;
  v_fields:=private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object(
    'subject',a.subject,'type',a.type,'status',a.status,'priority',a.priority,'description',a.description,
    'due_at',a.due_at,'start_at',a.start_at,'end_at',a.end_at,'completed_at',a.completed_at,
    'location',a.location,'outcome',a.outcome,'owner_id',a.owner_id,'updated_at',a.updated_at
  ));
  select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'id',r.id,'label',r.label)),'[]') into v_links
    from (select p.kind,p.id,private.workspace_bookmark_label(p_org,p.kind,p.id) label
      from (values('lead',a.lead_id),('contact',a.contact_id),('company',a.company_id),('deal',a.deal_id),('quotation',a.quotation_id)) p(kind,id)
      where p.id is not null and private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,jsonb_build_object(p.kind||'_id',true))?(p.kind||'_id')) r where r.label is not null;
  return jsonb_build_object('record',v_fields,'related',v_links);
end;$$;
revoke all on function public.workspace_activity_detail(uuid,uuid) from public,anon,authenticated;
grant execute on function public.workspace_activity_detail(uuid,uuid) to authenticated;
