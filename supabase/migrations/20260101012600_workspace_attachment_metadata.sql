-- Private classification metadata, separate from immutable registered file identity and storage accounting.
create table private.workspace_attachment_metadata (
 attachment_id uuid primary key references public.attachments(id) on delete cascade,
 organization_id uuid not null references public.organizations(id) on delete cascade,
 category text not null check(category in ('uncategorized','customer_document','proposal','agreement','billing','reference','other')),
 description text check(description is null or (char_length(description) between 1 and 500)),
 revision integer not null check(revision>0)
);
alter table private.workspace_attachment_metadata enable row level security;
revoke all on private.workspace_attachment_metadata from public,anon,authenticated,service_role;

create function private.workspace_attachment_parent(a public.attachments) returns text
language sql immutable set search_path='' as $$
 select case when a.lead_id is not null then 'lead' when a.contact_id is not null then 'contact'
 when a.company_id is not null then 'company' when a.deal_id is not null then 'deal'
 when a.quotation_id is not null then 'quotation' when a.product_id is not null then 'product' end;
$$;
create function private.workspace_attachment_parent_id(a public.attachments) returns uuid
language sql immutable set search_path='' as $$
 select coalesce(a.lead_id,a.contact_id,a.company_id,a.deal_id,a.quotation_id,a.product_id);
$$;
create function private.workspace_attachment_metadata_scope(a public.attachments,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare entity text:=private.workspace_attachment_parent(a); parent uuid:=private.workspace_attachment_parent_id(a);
begin
 if a.id is null or a.deleted_at is not null or (select auth.uid()) is null
   or not private.has_full_workspace_membership(a.organization_id)
   or private.workspace_field_visible(a.organization_id,entity,'id') is not true
   or private.crm_parent_access(a.organization_id,entity,parent,p_write) is not true then return false; end if;
 if entity='quotation' and private.workspace_quotation_note_access(a.organization_id,p_write) is not true then return false; end if;
 if p_write then
   if a.owner_id is distinct from (select auth.uid()) then return false; end if;
   if entity='lead' and not exists(select 1 from public.leads l where l.id=parent and l.organization_id=a.organization_id
     and l.deleted_at is null and l.archived_at is null and l.converted_at is null) then return false; end if;
 end if;
 return true;
end; $$;
revoke all on function private.workspace_attachment_parent(public.attachments),private.workspace_attachment_parent_id(public.attachments),private.workspace_attachment_metadata_scope(public.attachments,boolean) from public,anon,authenticated,service_role;

create function public.workspace_attachment_metadata(p_org uuid,p_attachment uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.attachments%rowtype; m private.workspace_attachment_metadata%rowtype;
begin
 select * into a from public.attachments x where x.id=p_attachment and x.organization_id=p_org;
 if not found or private.workspace_attachment_metadata_scope(a,false) is not true then perform private.forbid(); end if;
 select * into m from private.workspace_attachment_metadata x where x.attachment_id=a.id and x.organization_id=p_org;
 return jsonb_build_object('attachmentId',a.id,'category',coalesce(m.category,'uncategorized'),
   'description',m.description,'revision',coalesce(m.revision,0),'editable',private.workspace_attachment_metadata_scope(a,true));
end; $$;

create function public.save_workspace_attachment_metadata(p_org uuid,p_attachment uuid,p_expected integer,p_category text,p_description text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare a public.attachments%rowtype; current_a public.attachments%rowtype; m private.workspace_attachment_metadata%rowtype;
 entity text; parent uuid; description text:=nullif(btrim(p_description),''); category_changed boolean; description_changed boolean;
begin
 if p_expected is null or p_expected<0 or p_category is null
   or p_category not in ('uncategorized','customer_document','proposal','agreement','billing','reference','other')
   or char_length(description)>500 then perform private.fail('Invalid file details.'); end if;
 select * into a from public.attachments x where x.id=p_attachment and x.organization_id=p_org;
 if not found or private.workspace_attachment_metadata_scope(a,true) is not true then perform private.forbid(); end if;
 entity:=private.workspace_attachment_parent(a); parent:=private.workspace_attachment_parent_id(a);
 case entity
  when 'lead' then perform 1 from public.leads where organization_id=p_org and id=parent for update;
  when 'contact' then perform 1 from public.contacts where organization_id=p_org and id=parent for update;
  when 'company' then perform 1 from public.companies where organization_id=p_org and id=parent for update;
  when 'deal' then perform 1 from public.deals where organization_id=p_org and id=parent for update;
  when 'quotation' then perform 1 from public.quotations where organization_id=p_org and id=parent for update;
  when 'product' then perform 1 from public.products where organization_id=p_org and id=parent for update;
 end case;
 if not found then perform private.forbid(); end if;
 select * into current_a from public.attachments x where x.id=p_attachment and x.organization_id=p_org for update;
 if not found or private.workspace_attachment_parent(current_a) is distinct from entity
   or private.workspace_attachment_parent_id(current_a) is distinct from parent
   or private.workspace_attachment_metadata_scope(current_a,true) is not true then perform private.forbid(); end if;
 select * into m from private.workspace_attachment_metadata x where x.attachment_id=p_attachment and x.organization_id=p_org for update;
 if coalesce(m.revision,0) is distinct from p_expected then raise exception 'File details changed; refresh' using errcode='40001'; end if;
 category_changed:=coalesce(m.category,'uncategorized') is distinct from p_category;
 description_changed:=m.description is distinct from description;
 if category_changed or description_changed then
   insert into private.workspace_attachment_metadata(attachment_id,organization_id,category,description,revision)
    values(p_attachment,p_org,p_category,description,p_expected+1)
    on conflict(attachment_id) do update set category=excluded.category,description=excluded.description,revision=excluded.revision
    where workspace_attachment_metadata.organization_id=excluded.organization_id;
   if not found then perform private.forbid(); end if;
   perform private.log_audit('organization',p_org,'workspace.attachment.metadata','attachments',p_attachment,
    'File details changed',jsonb_build_object('revision',p_expected+1,'category_changed',category_changed,'description_changed',description_changed));
   return jsonb_build_object('attachmentId',p_attachment,'category',p_category,'description',description,'revision',p_expected+1,'editable',true);
 end if;
 return jsonb_build_object('attachmentId',p_attachment,'category',p_category,'description',description,'revision',p_expected,'editable',true);
end; $$;
revoke all on function public.workspace_attachment_metadata(uuid,uuid),public.save_workspace_attachment_metadata(uuid,uuid,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_attachment_metadata(uuid,uuid),public.save_workspace_attachment_metadata(uuid,uuid,integer,text,text) to authenticated;
