-- Designate an already-registered private raster attachment as a contact photo or company logo.
-- No new public storage, no broad table grants, and no attachment deletion on replacement.
create table private.workspace_record_images (
  organization_id uuid not null,
  kind text not null check(kind in ('contact','company')),
  record_id uuid not null,
  contact_id uuid,
  company_id uuid,
  attachment_id uuid references public.attachments(id) on delete set null,
  revision integer not null default 1 check(revision between 1 and 2147483647),
  primary key(organization_id,kind,record_id),
  foreign key(organization_id,contact_id) references public.contacts(organization_id,id) on delete cascade,
  foreign key(organization_id,company_id) references public.companies(organization_id,id) on delete cascade,
  check((kind='contact' and contact_id is not null and contact_id=record_id and company_id is null)
     or (kind='company' and company_id is not null and company_id=record_id and contact_id is null))
);
alter table private.workspace_record_images enable row level security;
revoke all on private.workspace_record_images from public,anon,authenticated,service_role;

create function private.workspace_record_image_allowed(p_org uuid,p_kind text,p_record uuid,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare v_owner uuid; v_field text; v_module text;
begin
  if p_kind='contact' then
    v_field:='photo'; v_module:='contacts';
    select owner_id into v_owner from public.contacts where organization_id=p_org and id=p_record and deleted_at is null;
  elsif p_kind='company' then
    v_field:='logo'; v_module:='companies';
    select owner_id into v_owner from public.companies where organization_id=p_org and id=p_record and deleted_at is null;
  else return false; end if;
  if not found or private.has_full_workspace_membership(p_org) is not true
    or private.crm_can(p_org,v_module,v_module||'.read',v_owner,false) is not true
    or private.workspace_field_visible(p_org,p_kind,'id') is not true
    or private.workspace_field_visible(p_org,p_kind,v_field) is not true then return false; end if;
  if not p_write then return true; end if;
  return private.crm_parent_access(p_org,p_kind,p_record,true) is true
    and exists(select 1 from public.organization_memberships m join public.organization_roles r
      on r.id=m.role_id and r.organization_id=m.organization_id where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
      and (r.is_superuser or not exists(select 1 from public.field_permissions f
        where f.organization_id=p_org and f.role_id=r.id and f.entity=p_kind and f.field=v_field
        and f.access in ('hidden','read'))));
end; $$;
revoke all on function private.workspace_record_image_allowed(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;

create function private.workspace_record_image_eligible(p_org uuid,p_kind text,p_record uuid,p_attachment uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.attachments a where a.organization_id=p_org and a.id=p_attachment
  and a.deleted_at is null and a.mime_type in ('image/png','image/jpeg','image/webp') and a.size_bytes between 1 and 5242880
  and ((p_kind='contact' and a.contact_id=p_record) or (p_kind='company' and a.company_id=p_record)));
$$;
revoke all on function private.workspace_record_image_eligible(uuid,text,uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_record_image(p_org uuid,p_kind text,p_record uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_id uuid; v_revision integer;
begin
 if private.workspace_record_image_allowed(p_org,p_kind,p_record,false) is not true then return null; end if;
 select attachment_id,revision into v_id,v_revision from private.workspace_record_images
  where organization_id=p_org and kind=p_kind and record_id=p_record;
 if private.workspace_record_image_eligible(p_org,p_kind,p_record,v_id) is not true then v_id:=null; end if;
 return jsonb_build_object('attachmentId',v_id,'revision',coalesce(v_revision,0),
  'editable',private.workspace_record_image_allowed(p_org,p_kind,p_record,true) is true);
end; $$;
revoke all on function public.workspace_record_image(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_record_image(uuid,text,uuid) to authenticated;

create function public.save_workspace_record_image(p_org uuid,p_kind text,p_record uuid,p_expected integer,p_attachment uuid)
returns text language plpgsql volatile security definer set search_path='' as $$
declare v_id uuid; v_revision integer;
begin
 if private.workspace_record_image_allowed(p_org,p_kind,p_record,true) is not true then perform private.forbid(); end if;
 if p_expected is null or p_expected<0 then return 'invalid'; end if;
 if p_kind='contact' then
   perform 1 from public.contacts where organization_id=p_org and id=p_record and deleted_at is null for update;
 elsif p_kind='company' then
   perform 1 from public.companies where organization_id=p_org and id=p_record and deleted_at is null for update;
 else perform private.forbid(); end if;
 if not found or private.workspace_record_image_allowed(p_org,p_kind,p_record,true) is not true then perform private.forbid(); end if;
 if p_attachment is not null then
   perform 1 from public.attachments a where a.organization_id=p_org and a.id=p_attachment
    and a.deleted_at is null and a.mime_type in ('image/png','image/jpeg','image/webp') and a.size_bytes between 1 and 5242880
    and ((p_kind='contact' and a.contact_id=p_record) or (p_kind='company' and a.company_id=p_record)) for share;
   if not found then return 'invalid'; end if;
 end if;
 select attachment_id,revision into v_id,v_revision from private.workspace_record_images
  where organization_id=p_org and kind=p_kind and record_id=p_record;
 if p_expected<>coalesce(v_revision,0) then return 'conflict'; end if;
 if p_attachment is not distinct from v_id then return 'unchanged'; end if;
 if v_revision=2147483647 then return 'conflict'; end if;
 insert into private.workspace_record_images as previous(organization_id,kind,record_id,contact_id,company_id,attachment_id,revision)
  values(p_org,p_kind,p_record,case when p_kind='contact' then p_record end,case when p_kind='company' then p_record end,p_attachment,1)
  on conflict(organization_id,kind,record_id) do update set attachment_id=excluded.attachment_id,revision=previous.revision+1;
 perform private.log_audit('organization',p_org,p_kind||'.image_changed',p_kind||'s',p_record,null,
   jsonb_build_object('image_selected',p_attachment is not null));
 return 'saved';
end; $$;
revoke all on function public.save_workspace_record_image(uuid,text,uuid,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_workspace_record_image(uuid,text,uuid,integer,uuid) to authenticated;
