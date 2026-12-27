-- Support documents use a distinct private bucket, not the CRM entity path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('support-documents','support-documents',false,10485760,array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
do $bucket_check$
begin
  if not exists(select 1 from storage.buckets where id='support-documents' and not public
      and file_size_limit=10485760 and allowed_mime_types=array['application/pdf','image/png','image/jpeg','image/webp']) then
    raise exception 'Support documents require a private and bounded bucket';
  end if;
end;
$bucket_check$;

create unique index support_tickets_organization_identity on public.support_tickets(organization_id,id);
create table private.support_ticket_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ticket_id uuid not null,
  visibility text not null check(visibility in ('public','internal')),
  file_name text not null check(char_length(file_name) between 1 and 180 and file_name !~ '[[:cntrl:]]'
    and position('/' in file_name)=0 and position(chr(92) in file_name)=0),
  mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg','image/webp')),
  size_bytes bigint not null check(size_bytes between 1 and 10485760),
  created_at timestamptz not null default statement_timestamp(),
  deleted_at timestamptz,
  foreign key(organization_id,ticket_id) references public.support_tickets(organization_id,id) on delete cascade
);
create index support_ticket_documents_recent on private.support_ticket_documents(ticket_id,created_at desc,id) where deleted_at is null;
alter table private.support_ticket_documents enable row level security;
revoke all on private.support_ticket_documents from public,anon,authenticated,service_role;

-- Keep total tenant usage consistent with quota accounting for other attachments.
create trigger support_ticket_documents_quota
  before insert or update of deleted_at on private.support_ticket_documents
  for each row execute function private.attachments_quota();

-- Defend private access even if other storage policies are added later.
create policy no_direct_support_documents_read on storage.objects as restrictive for select to anon,authenticated
  using(bucket_id<>'support-documents');
create policy no_direct_support_documents_insert on storage.objects as restrictive for insert to anon,authenticated
  with check(bucket_id<>'support-documents');
create policy no_direct_support_documents_update on storage.objects as restrictive for update to anon,authenticated
  using(bucket_id<>'support-documents') with check(bucket_id<>'support-documents');
create policy no_direct_support_documents_delete on storage.objects as restrictive for delete to anon,authenticated
  using(bucket_id<>'support-documents');

create function private.support_document_access(p_org uuid,p_creator uuid,p_platform boolean,p_visibility text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select auth.uid()) is not null and case
    when p_platform=true then private.has_platform_permission('support.read')
      and (p_visibility='public' or (p_visibility='internal' and (select auth.jwt())->>'aal'='aal2'))
    when p_platform=false then p_visibility='public' and private.is_org_member(p_org)
      and (p_creator=(select auth.uid()) or private.has_permission(p_org,'settings.manage'))
    else false end,false);
$$;

create function public.read_support_ticket_documents(p_org uuid,p_ticket uuid,p_platform boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t public.support_tickets%rowtype;
begin
  select * into t from public.support_tickets where id=p_ticket and organization_id=p_org;
  if not found or not private.support_document_access(p_org,t.created_by,p_platform,'public') then perform private.forbid(); end if;
  return coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id) from (
    select d.id,d.file_name,d.mime_type,d.size_bytes,d.visibility,d.created_at
    from private.support_ticket_documents d where d.organization_id=p_org and d.ticket_id=p_ticket and d.deleted_at is null
      and private.support_document_access(p_org,t.created_by,p_platform,d.visibility)
    order by d.created_at desc,d.id limit 30
  ) q),'[]'::jsonb);
end;
$$;

create function public.authorize_support_ticket_document(p_org uuid,p_ticket uuid,p_document uuid,p_platform boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d private.support_ticket_documents%rowtype; t public.support_tickets%rowtype; v_path text;
begin
  select * into t from public.support_tickets where id=p_ticket and organization_id=p_org;
  if not found then perform private.forbid(); end if;
  select * into d from private.support_ticket_documents
    where id=p_document and organization_id=p_org and ticket_id=p_ticket and deleted_at is null;
  if not found or not private.support_document_access(p_org,t.created_by,p_platform,d.visibility) then perform private.forbid(); end if;
  v_path:=p_org::text||'/'||p_ticket::text||'/'||d.id::text;
  -- Never authorize an arbitrary or missing provider object, including a mismatched bucket.
  if not exists(select 1 from storage.objects o where o.bucket_id='support-documents' and o.name=v_path) then return null; end if;
  return jsonb_build_object('path',v_path,'file_name',d.file_name);
end;
$$;

revoke all on function private.support_document_access(uuid,uuid,boolean,text),
  public.read_support_ticket_documents(uuid,uuid,boolean),
  public.authorize_support_ticket_document(uuid,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.read_support_ticket_documents(uuid,uuid,boolean),
  public.authorize_support_ticket_document(uuid,uuid,uuid,boolean) to authenticated;
