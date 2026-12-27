-- Keep one tag per change, atomic and permission checked; no direct Data API changes.
revoke all on public.record_tags from public,anon,authenticated;

create function private.workspace_directory_tag_access(p_org uuid,p_entity text,p_id uuid,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_role uuid; v_super boolean; v_owner uuid; v_module text;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_id is null then return false; end if;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r
    on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return false; end if;
  if not v_super and exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role
    and f.entity=p_entity and (f.field='tags' or f.field='id')
    and (f.access='hidden' or (p_write and f.field='tags' and f.access='read'))) then return false; end if;
  v_module:=p_entity||'s';
  if p_entity='company' then
    v_module:='companies';
    select owner_id into v_owner from public.companies where organization_id=p_org and id=p_id and deleted_at is null;
  else
    select owner_id into v_owner from public.contacts where organization_id=p_org and id=p_id and deleted_at is null;
  end if;
  if not found then return false; end if;
  return private.crm_can(p_org,v_module,v_module||'.read',v_owner,false)
    and (not p_write or private.crm_can(p_org,v_module,v_module||'.update',v_owner,true));
end; $$;
revoke all on function private.workspace_directory_tag_access(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_directory_tags(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_assigned jsonb; v_choices jsonb; v_edit boolean;
begin
  if not private.workspace_directory_tag_access(p_org,p_entity,p_id,false) then return null; end if;
  v_edit:=private.workspace_directory_tag_access(p_org,p_entity,p_id,true);
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name,s.id),'[]'::jsonb) into v_assigned
  from (select t.id,t.name from public.record_tags r join public.tags t on t.organization_id=r.organization_id and t.id=r.tag_id
    where r.organization_id=p_org and r.entity_type=p_entity and r.entity_id=p_id order by t.name,t.id limit 101) s;
  if v_edit then
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name,s.id),'[]'::jsonb) into v_choices
    from (select t.id,t.name from public.tags t where t.organization_id=p_org
      and not exists(select 1 from public.record_tags r where r.organization_id=p_org and r.tag_id=t.id and r.entity_type=p_entity and r.entity_id=p_id)
      order by t.name,t.id limit 101) s;
  end if;
  return jsonb_build_object('assigned',v_assigned,'choices',coalesce(v_choices,'[]'::jsonb),'canEdit',v_edit);
end; $$;
revoke all on function public.workspace_directory_tags(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_directory_tags(uuid,text,uuid) to authenticated;

create function public.update_workspace_directory_tag(p_org uuid,p_entity text,p_id uuid,p_tag uuid,p_add boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_locked uuid; v_count int;
begin
  if p_tag is null or p_add is null or not private.workspace_directory_tag_access(p_org,p_entity,p_id,true)
    then perform private.forbid(); end if;
  if p_entity='contact' then
    select id into v_locked from public.contacts where organization_id=p_org and id=p_id and deleted_at is null for update;
  else
    select id into v_locked from public.companies where organization_id=p_org and id=p_id and deleted_at is null for update;
  end if;
  if v_locked is null or not private.workspace_directory_tag_access(p_org,p_entity,p_id,true)
    then perform private.forbid(); end if;
  if p_add then
    perform 1 from public.tags t where t.organization_id=p_org and t.id=p_tag for key share;
    if not found then perform private.forbid(); end if;
    if exists(select 1 from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=p_id and tag_id=p_tag)
      then return false; end if;
    if (select count(*) from (select 1 from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=p_id limit 30) s)>=30
      then raise exception using errcode='22023', message='record_tag_limit'; end if;
    insert into public.record_tags(organization_id,tag_id,entity_type,entity_id)
      values(p_org,p_tag,p_entity,p_id) on conflict do nothing;
  else
    delete from public.record_tags where organization_id=p_org and entity_type=p_entity and entity_id=p_id and tag_id=p_tag;
  end if;
  get diagnostics v_count = row_count;
  if v_count>0 then
    perform private.log_audit('organization',p_org,case when p_add then 'record.tag_added' else 'record.tag_removed' end,
      p_entity,p_id,null,jsonb_build_object('tag_id',p_tag));
  end if;
  return v_count>0;
end; $$;
revoke all on function public.update_workspace_directory_tag(uuid,text,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.update_workspace_directory_tag(uuid,text,uuid,uuid,boolean) to authenticated;

