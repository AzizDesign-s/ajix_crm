-- Read-only exact duplicate hints. Never use restricted fields to form or explain a match.
create index companies_dedupe_name_idx on public.companies(organization_id,lower(btrim(name))) where deleted_at is null;
create index companies_dedupe_email_idx on public.companies(organization_id,private.normalize_email(email::text)) where deleted_at is null;

create function public.workspace_directory_duplicate_review(p_org uuid,p_entity text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_role uuid; v_super boolean; v_owner uuid; v_name text; v_email text; v_phone text;
  v_hidden text[]; v_module text; v_result jsonb;
  v_name_allowed boolean; v_email_allowed boolean; v_phone_allowed boolean;
begin
  if p_entity is null or p_entity not in ('contact','company') or p_id is null then return null; end if;
  v_module:=case p_entity when 'contact' then 'contacts' else 'companies' end;
  select r.id,r.is_superuser into v_role,v_super
  from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
  where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then return null; end if;
  select coalesce(array_agg(f.field),'{}'::text[]) into v_hidden
    from public.field_permissions f where f.organization_id=p_org and f.role_id=v_role and f.entity=p_entity and f.access='hidden' and not v_super;
  if 'id'=any(v_hidden) then return null; end if;
  v_name_allowed:=case p_entity when 'contact' then not (v_hidden && array['full_name','first_name','last_name']) else not ('name'=any(v_hidden)) end;
  v_email_allowed:=not (v_hidden && array['email','emails','email_normalized']);
  v_phone_allowed:=not (v_hidden && array['phone','phones','phone_normalized','whatsapp']);
  if p_entity='contact' then
    select c.owner_id,
      case when v_email_allowed then nullif(c.email_normalized,'') end,
      case when v_phone_allowed and length(c.phone_normalized)>=7 then c.phone_normalized end
    into v_owner,v_email,v_phone from public.contacts c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null;
  else
    select c.owner_id,
      case when v_name_allowed then nullif(lower(btrim(c.name)),'') end,
      case when v_email_allowed then nullif(private.normalize_email(c.email::text),'') end
    into v_owner,v_name,v_email from public.companies c where c.organization_id=p_org and c.id=p_id and c.deleted_at is null;
  end if;
  if not found or not private.crm_can(p_org,v_module,v_module||'.read',v_owner,false) then return null; end if;
  if p_entity='contact' then
    if not (v_email_allowed or v_phone_allowed) then return null; end if;
    select coalesce(jsonb_agg(item order by id),'[]'::jsonb) into v_result
      from (select c.id,jsonb_build_object('id',c.id,'label',case when v_name_allowed then c.full_name end,
        'email',coalesce(c.email_normalized=v_email,false),'phone',coalesce(c.phone_normalized=v_phone,false),'name',false) item
        from public.contacts c where c.organization_id=p_org and c.id<>p_id and c.deleted_at is null
        and (c.email_normalized=v_email or c.phone_normalized=v_phone)
        and private.crm_can(p_org,v_module,v_module||'.read',c.owner_id,false)
        order by c.id limit 6) s;
  else
    if not (v_name_allowed or v_email_allowed) then return null; end if;
    select coalesce(jsonb_agg(item order by id),'[]'::jsonb) into v_result
      from (select c.id,jsonb_build_object('id',c.id,'label',case when v_name_allowed then c.name end,
        'email',coalesce(private.normalize_email(c.email::text)=v_email,false),'phone',false,
        'name',coalesce(lower(btrim(c.name))=v_name,false)) item
        from public.companies c where c.organization_id=p_org and c.id<>p_id and c.deleted_at is null
        and (lower(btrim(c.name))=v_name or private.normalize_email(c.email::text)=v_email)
        and private.crm_can(p_org,v_module,v_module||'.read',c.owner_id,false)
        order by c.id limit 6) s;
  end if;
  return v_result;
end; $$;
revoke all on function public.workspace_directory_duplicate_review(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_directory_duplicate_review(uuid,text,uuid) to authenticated;

