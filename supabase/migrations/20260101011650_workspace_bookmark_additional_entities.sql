-- Add Product and Activity bookmarks, retaining every existing favorite and
-- recent record. Label projection always checks current tenant access.
alter table public.favorites drop constraint favorites_entity_type_check;
alter table public.favorites add constraint favorites_entity_type_check check(entity_type in ('lead','contact','company','deal','quotation','product','activity'));
alter table public.recently_viewed drop constraint recently_viewed_entity_type_check;
alter table public.recently_viewed add constraint recently_viewed_entity_type_check check(entity_type in ('lead','contact','company','deal','quotation','product','activity'));
create or replace function private.workspace_bookmark_label(p_org uuid,p_kind text,p_id uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_role uuid; v_super boolean; v_label text;
begin
  select r.id,r.is_superuser into v_role,v_super from public.organization_memberships m
    join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found or private.org_can_read(p_org) is not true then return null; end if;
  case p_kind
  when 'lead' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'lead',v_super,'{"full_name":true}')?'full_name') then return null; end if;
    select l.full_name into v_label from public.leads l where l.organization_id=p_org and l.id=p_id and l.deleted_at is null and private.crm_can(p_org,'leads','leads.read',l.owner_id,false);
  when 'contact' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'contact',v_super,'{"full_name":true}')?'full_name') then return null; end if;
    select c.full_name into v_label from public.contacts c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false);
  when 'company' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'company',v_super,'{"name":true}')?'name') then return null; end if;
    select c.name into v_label from public.companies c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null and private.crm_can(p_org,'companies','companies.read',c.owner_id,false);
  when 'deal' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'deal',v_super,'{"name":true}')?'name') then return null; end if;
    select d.name into v_label from public.deals d where d.organization_id=p_org and d.id=p_id and d.deleted_at is null and private.crm_can(p_org,'deals','deals.read',d.owner_id,false);
  when 'quotation' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'quotation',v_super,'{"quote_number":true}')?'quote_number') then return null; end if;
    select q.quote_number into v_label from public.quotations q where q.organization_id=p_org and q.id=p_id and q.deleted_at is null
      and (private.crm_can(p_org,'quotations','quotations.read',q.owner_id,false) or private.crm_can(p_org,'quotations','quotations.approve',q.owner_id,false));
  when 'product' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'product',v_super,'{"name":true}')?'name') then return null; end if;
    select x.name into v_label from public.products x where x.organization_id=p_org and x.id=p_id and x.deleted_at is null and private.crm_can(p_org,'products','products.read',x.owner_id,false);
  when 'activity' then
    if not (private.workspace_remove_hidden_projection(p_org,v_role,'activity',v_super,'{"subject":true}')?'subject') then return null; end if;
    select x.subject into v_label from public.activities x where x.organization_id=p_org and x.id=p_id and x.deleted_at is null and private.crm_can(p_org,'activities','activities.read',x.owner_id,false);
  else return null;
  end case;
  return nullif(left(v_label,200),'');
end;$$;
create or replace function public.workspace_record_bookmarks(p_org uuid,p_operation text,p_kind text default null,p_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); v_label text; v_result jsonb;
begin
  if actor is null or private.org_can_read(p_org) is not true or not private.has_full_workspace_membership(p_org)
    then perform private.forbid(); end if;
  if p_operation='list' then
    select jsonb_build_object(
      'recent',coalesce((select jsonb_agg(jsonb_build_object('kind',x.entity_type,'id',x.entity_id,'label',x.label) order by x.viewed_at desc,x.entity_id)
        from (select r.entity_type,r.entity_id,r.viewed_at,private.workspace_bookmark_label(p_org,r.entity_type,r.entity_id) label
          from public.recently_viewed r where r.organization_id=p_org and r.user_id=actor
          order by r.viewed_at desc,r.entity_id limit 100) x where x.label is not null),'[]'),
      'favorites',coalesce((select jsonb_agg(jsonb_build_object('kind',x.entity_type,'id',x.entity_id,'label',x.label) order by x.created_at desc,x.entity_id)
        from (select f.entity_type,f.entity_id,f.created_at,private.workspace_bookmark_label(p_org,f.entity_type,f.entity_id) label
          from public.favorites f where f.organization_id=p_org and f.user_id=actor
          order by f.created_at desc,f.entity_id limit 50) x where x.label is not null),'[]')
    ) into v_result;
    -- Only the first ten currently visible entries in each bounded group.
    return jsonb_build_object('recent',jsonb_path_query_array(v_result->'recent','$[0 to 9]'),
      'favorites',jsonb_path_query_array(v_result->'favorites','$[0 to 9]'));
  end if;
  v_label:=private.workspace_bookmark_label(p_org,p_kind,p_id);
  if p_operation='recent' and v_label is null then return 'null'::jsonb; end if;
  if p_operation='status' then
    if v_label is null then return 'null'::jsonb; end if;
    return to_jsonb(v_label is not null and exists(select 1 from public.favorites f where f.organization_id=p_org and f.user_id=actor and f.entity_type=p_kind and f.entity_id=p_id));
  end if;
  if v_label is null or p_operation not in ('recent','toggle') then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||':bookmark:'||actor::text,0));
  v_label:=private.workspace_bookmark_label(p_org,p_kind,p_id);
  if v_label is null then perform private.forbid(); end if;
  if p_operation='recent' then
    insert into public.recently_viewed(organization_id,user_id,entity_type,entity_id,label,viewed_at)
      values(p_org,actor,p_kind,p_id,v_label,now())
      on conflict(user_id,entity_type,entity_id) do update set label=excluded.label,viewed_at=excluded.viewed_at
      where recently_viewed.organization_id=excluded.organization_id;
    delete from public.recently_viewed r where r.organization_id=p_org and r.user_id=actor and (r.entity_type,r.entity_id) in (
      select old.entity_type,old.entity_id from public.recently_viewed old where old.organization_id=p_org and old.user_id=actor
      order by old.viewed_at desc,old.entity_id offset 100
    );
    return 'null'::jsonb;
  end if;
  delete from public.favorites f where f.organization_id=p_org and f.user_id=actor and f.entity_type=p_kind and f.entity_id=p_id;
  if found then return 'false'::jsonb; end if;
  if (select count(*) from public.favorites f where f.organization_id=p_org and f.user_id=actor)>=50 then
    raise exception 'Favorite limit reached' using errcode='22023';
  end if;
  insert into public.favorites(organization_id,user_id,entity_type,entity_id) values(p_org,actor,p_kind,p_id);
  return 'true'::jsonb;
end;$$;

