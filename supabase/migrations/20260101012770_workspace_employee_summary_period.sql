-- Employee card authorization is required; all data separately intersects the viewer's current module, record and field permissions.
create or replace function public.workspace_employee_record_summary(p_org uuid,p_membership uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare card jsonb; target uuid; tz text; as_of timestamptz:=statement_timestamp(); v_period_start timestamptz;
  vl bigint; vc bigint; vco bigint; vd bigint; vq bigint; va bigint; vn bigint; vw bigint; vt bigint; vf bigint;
begin
  card:=public.workspace_employee_card(p_org,p_membership);
  if card->>'status' is distinct from 'active' or card->>'license' is distinct from 'full' then return null; end if;
  select m.user_id,o.timezone into target,tz from public.organization_memberships m join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and m.id=p_membership and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  v_period_start:=(((as_of at time zone tz)::date-29)::timestamp at time zone tz);
  if private.crm_can(p_org,'leads','leads.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id','archived_at']) f(field) where private.workspace_field_visible(p_org,'lead',f.field) is not true) then
    select count(*) into vl from public.leads l where l.organization_id=p_org and l.owner_id=target and l.deleted_at is null and l.archived_at is null;
    if private.workspace_field_visible(p_org,'lead','created_at') is true then
      select count(*) into vn from public.leads l where l.organization_id=p_org and l.owner_id=target and l.deleted_at is null and l.archived_at is null and l.created_at>=v_period_start and l.created_at<=as_of;
    end if;
  end if;
  if private.crm_can(p_org,'contacts','contacts.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id','archived_at']) f(field) where private.workspace_field_visible(p_org,'contact',f.field) is not true) then
    select count(*) into vc from public.contacts c where c.organization_id=p_org and c.owner_id=target and c.deleted_at is null and c.archived_at is null;
  end if;
  if private.crm_can(p_org,'companies','companies.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id','archived_at']) f(field) where private.workspace_field_visible(p_org,'company',f.field) is not true) then
    select count(*) into vco from public.companies c where c.organization_id=p_org and c.owner_id=target and c.deleted_at is null and c.archived_at is null;
  end if;
  if private.crm_can(p_org,'deals','deals.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id']) f(field) where private.workspace_field_visible(p_org,'deal',f.field) is not true) then
    select count(*) into vd from public.deals d where d.organization_id=p_org and d.owner_id=target and d.deleted_at is null;
    if not exists(select 1 from unnest(array['status','won_at']) f(field) where private.workspace_field_visible(p_org,'deal',f.field) is not true) then
      select count(*) into vw from public.deals d where d.organization_id=p_org and d.owner_id=target and d.deleted_at is null and d.status='won' and d.won_at>=v_period_start and d.won_at<=as_of;
    end if;
  end if;
  if private.crm_can(p_org,'quotations','quotations.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id']) f(field) where private.workspace_field_visible(p_org,'quotation',f.field) is not true) then
    select count(*) into vq from public.quotations q where q.organization_id=p_org and q.owner_id=target and q.deleted_at is null;
  end if;
  if private.crm_can(p_org,'activities','activities.read',target,false) is true
    and not exists(select 1 from unnest(array['id','owner_id']) f(field) where private.workspace_field_visible(p_org,'activity',f.field) is not true) then
    select count(*) into va from public.activities a where a.organization_id=p_org and a.owner_id=target and a.deleted_at is null;
    if not exists(select 1 from unnest(array['status','type','completed_at']) f(field) where private.workspace_field_visible(p_org,'activity',f.field) is not true) then
      select count(*) filter(where a.type='task'),count(*) filter(where a.type='follow_up') into vt,vf
        from public.activities a where a.organization_id=p_org and a.owner_id=target and a.deleted_at is null and a.status='completed' and a.completed_at>=v_period_start and a.completed_at<=as_of;
    end if;
  end if;
  return jsonb_build_object('scope',card->>'scope','assigned',jsonb_build_object('leads',vl,'contacts',vc,'companies',vco,'deals',vd,'quotations',vq,'activities',va),
   'performance',jsonb_build_object('new_leads',vn,'won_deals',vw,'completed_tasks',vt,'completed_followups',vf));
end; $$;
revoke all on function public.workspace_employee_record_summary(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_employee_record_summary(uuid,uuid) to authenticated;
