-- A private upload is reserved before any app-server Storage write. No signed browser PUT.
create table private.support_document_ingress (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ticket_id uuid not null,
  actor uuid not null,
  platform boolean not null,
  visibility text not null check(visibility in ('public','internal') and (platform or visibility='public')),
  file_name text not null check(file_name ~ '^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,119}$'),
  mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg','image/webp')),
  size_bytes bigint not null check(size_bytes between 5 and 3145728),
  expires_at timestamptz not null default (clock_timestamp()+interval '10 minutes'),
  state text not null default 'reserved' check(state in ('reserved','committed','released'))
);
-- Keep released identities even after ticket removal to catch delayed Storage success.
create index support_document_ingress_org_active on private.support_document_ingress(organization_id,expires_at) where state='reserved';
create index support_document_ingress_expiry on private.support_document_ingress(expires_at,id) where state='reserved';
alter table private.support_document_ingress enable row level security;
revoke all on private.support_document_ingress from public,anon,authenticated,service_role;

create function private.check_support_document_ingress(p_org uuid,p_ticket uuid,p_platform boolean,p_visibility text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype;
begin
  if (select auth.uid()) is null or p_platform is null or p_visibility is null
    or p_visibility not in ('public','internal') then perform private.forbid(); end if;
  select * into t from public.support_tickets where organization_id=p_org and id=p_ticket for share;
  if not found or t.status in ('closed','resolved') then perform private.forbid(); end if;
  if p_platform then
    if coalesce((select auth.jwt())->>'aal','')<>'aal2'
      or not (private.has_platform_permission('support.read') and private.has_platform_permission('support.manage'))
      then perform private.forbid(); end if;
  else
    if p_visibility<>'public' then perform private.forbid(); end if;
    perform private.require_customer_ticket_write(t.organization_id,t.created_by);
  end if;
end;
$$;

create function public.reserve_support_document_upload(p_org uuid,p_ticket uuid,p_platform boolean,p_visibility text,
  p_name text,p_mime text,p_size integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_limit int; v_used bigint; v_upload uuid;
begin
  perform private.check_support_document_ingress(p_org,p_ticket,p_platform,p_visibility);
  if p_name is null or p_name !~ '^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,119}$'
    or p_mime is null or not coalesce(case p_mime
      when 'application/pdf' then lower(p_name) like '%.pdf'
      when 'image/png' then lower(p_name) like '%.png'
      when 'image/jpeg' then lower(p_name) like '%.jpg' or lower(p_name) like '%.jpeg'
      when 'image/webp' then lower(p_name) like '%.webp'
      else false end,false)
    or p_size is null or p_size not between 5 and 3145728 then
    raise exception 'Invalid attachment metadata' using errcode='22023'; end if;
  select o.storage_used_bytes into v_used from public.organizations o where o.id=p_org for update;
  if not found then perform private.forbid(); end if;
  select s.storage_limit_mb into v_limit from public.subscriptions s where s.organization_id=p_org
    and s.status in ('trialing','active','grace') limit 1;
  if not found then return jsonb_build_object('result','unavailable'); end if;
  if v_limit is not null and v_used+p_size>v_limit::bigint*1048576 then return jsonb_build_object('result','quota'); end if;
  if (select count(*) from private.support_document_ingress r where organization_id=p_org and state='reserved')>=4
    or exists(select 1 from private.support_document_ingress r where organization_id=p_org and actor=(select auth.uid()) and state='reserved')
    then return jsonb_build_object('result','busy'); end if;
  if (select count(*) from private.support_ticket_documents where organization_id=p_org and ticket_id=p_ticket and deleted_at is null)>=30
    then return jsonb_build_object('result','quota'); end if;
  insert into private.support_document_ingress(organization_id,ticket_id,actor,platform,visibility,file_name,mime_type,size_bytes)
    values(p_org,p_ticket,(select auth.uid()),p_platform,p_visibility,p_name,p_mime,p_size)
    returning id into v_upload;
  update public.organizations set storage_used_bytes=v_used+p_size where id=p_org;
  return jsonb_build_object('result','reserved','id',v_upload);
end;
$$;

create function public.finalize_support_document_upload(p_upload uuid)
returns text language plpgsql security definer set search_path='' as $$
declare r private.support_document_ingress%rowtype; v_path text;
begin
  select * into r from private.support_document_ingress where id=p_upload and actor=(select auth.uid()) for update;
  if not found then perform private.forbid(); end if;
  if r.state='committed' then return 'committed'; end if;
  if r.state<>'reserved' or r.expires_at<=clock_timestamp() then return 'expired'; end if;
  perform private.check_support_document_ingress(r.organization_id,r.ticket_id,r.platform,r.visibility);
  v_path:=r.organization_id::text||'/'||r.ticket_id::text||'/'||r.id::text;
  if not exists(select 1 from storage.objects o where o.bucket_id='support-documents' and o.name=v_path
     and o.metadata->>'size'=r.size_bytes::text and o.metadata->>'mimetype'=r.mime_type)
    then return 'unverified'; end if;
  -- The existing quota trigger rechecks the current limit when canonical metadata is inserted.
  update public.organizations set storage_used_bytes=greatest(0,storage_used_bytes-r.size_bytes) where id=r.organization_id;
  if (select count(*) from private.support_ticket_documents where organization_id=r.organization_id and ticket_id=r.ticket_id and deleted_at is null)>=30
    then raise exception 'Attachment limit reached' using errcode='P0001'; end if;
  insert into private.support_ticket_documents(id,organization_id,ticket_id,visibility,file_name,mime_type,size_bytes)
    values(r.id,r.organization_id,r.ticket_id,r.visibility,r.file_name,r.mime_type,r.size_bytes);
  update private.support_document_ingress set state='committed' where id=r.id;
  perform private.log_audit(case when r.platform then 'platform' else 'organization' end,r.organization_id,
    'support_document.attached','support_ticket_documents',r.id,null,
    jsonb_build_object('ticket_id',r.ticket_id,'visibility',r.visibility,'size_bytes',r.size_bytes));
  return 'committed';
end;
$$;

create function public.release_support_document_upload(p_upload uuid)
returns text language plpgsql security definer set search_path='' as $$
declare r private.support_document_ingress%rowtype;
begin
  select * into r from private.support_document_ingress where id=p_upload and actor=(select auth.uid()) for update;
  if not found then perform private.forbid(); end if;
  if r.state='reserved' then
    update public.organizations set storage_used_bytes=greatest(0,storage_used_bytes-r.size_bytes) where id=r.organization_id;
    update private.support_document_ingress set state='released',file_name='released' where id=r.id;
    return 'released';
  end if;
  return r.state;
end;
$$;

-- Only configured maintenance can see failed object keys. Deletion is via Storage API, not SQL.
-- Repeated checks catch objects appearing after a provider timeout or a crashed request.
create function public.release_expired_support_document_uploads(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.support_document_ingress%rowtype; v_limit int:=least(20,greatest(1,coalesce(p_limit,20)));
begin
  if pg_catalog.pg_try_advisory_xact_lock(7311482,11340) is not true then return '[]'::jsonb; end if;
  for r in select * from private.support_document_ingress where state='reserved' and expires_at<=clock_timestamp()
    order by organization_id,expires_at,id limit v_limit for update skip locked loop
    update public.organizations set storage_used_bytes=greatest(0,storage_used_bytes-r.size_bytes) where id=r.organization_id;
    update private.support_document_ingress set state='released',file_name='released' where id=r.id;
  end loop;
  return coalesce((select jsonb_agg(q.path) from (
    select o.name as path from storage.objects o
    join private.support_document_ingress tombstone on tombstone.id=private.try_uuid(split_part(o.name,'/',3))
      and o.name=tombstone.organization_id::text||'/'||tombstone.ticket_id::text||'/'||tombstone.id::text
    where o.bucket_id='support-documents' and tombstone.state='released'
      and not exists(select 1 from private.support_ticket_documents d where d.id=tombstone.id)
    order by o.created_at,tombstone.id limit v_limit
  ) q),'[]'::jsonb);
end;
$$;

revoke all on function private.check_support_document_ingress(uuid,uuid,boolean,text),
  public.reserve_support_document_upload(uuid,uuid,boolean,text,text,text,integer),
  public.finalize_support_document_upload(uuid),public.release_support_document_upload(uuid),
  public.release_expired_support_document_uploads(integer) from public,anon,authenticated,service_role;
grant execute on function public.reserve_support_document_upload(uuid,uuid,boolean,text,text,text,integer),
  public.finalize_support_document_upload(uuid),public.release_support_document_upload(uuid) to authenticated;
grant execute on function public.release_expired_support_document_uploads(integer) to service_role;
