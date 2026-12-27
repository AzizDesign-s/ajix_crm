-- Customer timeline scope is separate from Platform Audit visibility.
create function private.workspace_timeline_org(p_entity text,p_id uuid,p_allow_support boolean default true)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_owner uuid;
begin
  if (select auth.uid()) is null then return null; end if;
  case p_entity
    when 'leads' then select organization_id,owner_id into v_org,v_owner from public.leads where id=p_id and deleted_at is null;
    when 'contacts' then select organization_id,owner_id into v_org,v_owner from public.contacts where id=p_id and deleted_at is null;
    when 'companies' then select organization_id,owner_id into v_org,v_owner from public.companies where id=p_id and deleted_at is null;
    when 'deals' then select organization_id,owner_id into v_org,v_owner from public.deals where id=p_id and deleted_at is null;
    when 'quotations' then select organization_id,owner_id into v_org,v_owner from public.quotations where id=p_id and deleted_at is null;
    when 'products' then select organization_id,owner_id into v_org,v_owner from public.products where id=p_id and deleted_at is null;
    else return null;
  end case;
  if v_org is null or not (private.crm_can(v_org,p_entity,p_entity||'.read',v_owner,false)
    or (p_allow_support and private.has_support_access(v_org,p_entity))) then return null; end if;
  return v_org;
end;
$$;
revoke all on function private.workspace_timeline_org(text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.workspace_timeline_org(text,uuid,boolean) to authenticated;

-- With hidden rules, keep only known typed diffs. Older/custom events may
-- embed hidden values in free text or nested JSON under unrelated keys.
create function private.workspace_typed_audit_diff(p_changes jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key,jsonb_build_object('from',e.value->'from','to',e.value->'to')),'{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p_changes)='object' then p_changes else '{}'::jsonb end) e
  where jsonb_typeof(e.value)='object' and e.value ? 'from' and e.value ? 'to'
  and (
    (e.key in ('estimated_value','score','probability','value','unit_price','max_discount_percent','annual_revenue','tax_rate')
      and jsonb_typeof(e.value->'from') in ('number','null') and jsonb_typeof(e.value->'to') in ('number','null'))
    or (e.key in ('priority','status')
      and (e.value->>'from' is null or e.value->>'from' in ('low','normal','medium','high','urgent','open','active','inactive','won','lost'))
      and (e.value->>'to' is null or e.value->>'to' in ('low','normal','medium','high','urgent','open','active','inactive','won','lost')))
    or (e.key in ('owner_id','status_id','source_id','pipeline_id','stage_id','category_id')
      and (e.value->>'from' is null or e.value->>'from' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
      and (e.value->>'to' is null or e.value->>'to' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'))
  );
$$;
revoke all on function private.workspace_typed_audit_diff(jsonb) from public,anon,authenticated,service_role;

create or replace function private.record_change_history(p_entity text,p_id uuid)
returns table(at timestamptz,action text,actor_id uuid,changes jsonb,summary text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.workspace_timeline_org(p_entity,p_id);
  v_role uuid; v_super boolean; v_restricted boolean; v_field_entity text;
begin
  if v_org is null then return; end if;
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=v_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full' and private.workspace_timeline_org(p_entity,p_id,false)=v_org;
  v_field_entity := case p_entity when 'companies' then 'company' else rtrim(p_entity,'s') end;
  v_restricted := not coalesce(v_super,false) and exists (
    select 1 from public.field_permissions f where f.organization_id=v_org and f.role_id=v_role and f.access='hidden'
  );

  return query
    select a.created_at,a.action,a.actor_id,
      case when v_role is null then null
           when not v_restricted then a.changes
           when a.action=p_entity||'.update' then private.workspace_typed_audit_diff(
             private.workspace_remove_hidden_projection(v_org,v_role,v_field_entity,false,
               case when jsonb_typeof(a.changes)='object' then a.changes else '{}'::jsonb end))
           else null end,
      case when v_role is null or v_restricted then null else a.summary end
    from public.audit_logs a
    where a.scope='organization' and a.organization_id=v_org and a.entity_type=p_entity and a.entity_id=p_id
    order by a.created_at desc,a.id desc limit 100;
end;
$$;

create or replace function public.record_timeline(p_entity text, p_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with parent as materialized (select private.workspace_timeline_org(p_entity,p_id) org)
  select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
    select 'activity' as kind, a.id, coalesce(a.completed_at, a.start_at, a.due_at, a.created_at) as at, a.type as subtype,
           a.subject as title, a.description as body, a.status, a.owner_id as actor_id, null::jsonb as changes
    from public.activities a, parent
    where a.organization_id=parent.org and a.deleted_at is null and (
      (p_entity = 'leads' and a.lead_id = p_id) or (p_entity = 'contacts' and a.contact_id = p_id)
      or (p_entity = 'companies' and a.company_id = p_id) or (p_entity = 'deals' and a.deal_id = p_id)
      or (p_entity = 'quotations' and a.quotation_id = p_id))
    union all
    select 'note', n.id, n.created_at, null, null, n.body, null, n.owner_id, null
    from public.notes n, parent
    where n.organization_id=parent.org and n.deleted_at is null and (
      (p_entity = 'leads' and n.lead_id = p_id) or (p_entity = 'contacts' and n.contact_id = p_id)
      or (p_entity = 'companies' and n.company_id = p_id) or (p_entity = 'deals' and n.deal_id = p_id)
      or (p_entity = 'quotations' and n.quotation_id = p_id))
    union all
    select 'stage', h.id, h.changed_at, h.to_status, st.name, fs.name, h.to_status, h.changed_by, null
    from public.deal_stage_history h
    join public.pipeline_stages st on st.id = h.to_stage_id
    left join public.pipeline_stages fs on fs.id = h.from_stage_id
    where p_entity = 'deals' and h.deal_id = p_id and h.organization_id=(select org from parent)
    union all
    select 'change', null, c.at, c.action, c.summary, null, null, c.actor_id, c.changes
    from private.record_change_history(p_entity, p_id) c
    union all
    select 'email', e.id, e.created_at, e.status, e.subject, e.body_preview, e.status, e.sent_by, null
    from public.email_logs e
    where e.organization_id=(select org from parent) and ((p_entity = 'leads' and e.lead_id = p_id) or (p_entity = 'contacts' and e.contact_id = p_id)
       or (p_entity = 'deals' and e.deal_id = p_id) or (p_entity = 'quotations' and e.quotation_id = p_id))
  ) x
$$;
