-- AJIX CRM — 0900 Private storage buckets with tenant-scoped paths.
-- Path convention: <organization_id>/<entity>/<record_id>/<uuid>-<file name>

create or replace function private.try_uuid(value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return value::uuid;
exception when others then
  return null;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('crm-files', 'crm-files', false, 20971520, array[
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/csv', 'text/plain',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('org-branding', 'org-branding', false, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create policy crm_files_select on storage.objects for select to authenticated
  using (bucket_id = 'crm-files'
         and exists (select 1 from public.attachments a where a.storage_path = name and a.deleted_at is null));

create policy crm_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-files'
              and private.org_can_write(private.try_uuid((storage.foldername(name))[1])));

create policy crm_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'crm-files'
         and exists (select 1 from public.attachments a where a.storage_path = name
                     and (a.owner_id = (select auth.uid()) or private.has_permission(a.organization_id, 'settings.manage'))));

create policy org_branding_select on storage.objects for select to authenticated
  using (bucket_id = 'org-branding'
         and (private.is_org_member(private.try_uuid((storage.foldername(name))[1])) or private.is_platform_user()));

create policy org_branding_write on storage.objects for insert to authenticated
  with check (bucket_id = 'org-branding'
              and private.crm_allowed(private.try_uuid((storage.foldername(name))[1]), 'settings', 'settings.manage', true));

create policy org_branding_delete on storage.objects for delete to authenticated
  using (bucket_id = 'org-branding'
         and private.crm_allowed(private.try_uuid((storage.foldername(name))[1]), 'settings', 'settings.manage', true));

-- Storage quota: attachments may not exceed the subscription's storage limit.
create or replace function private.attachments_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit_mb int;
  v_used bigint;
begin
  if tg_op = 'INSERT' then
    select s.storage_limit_mb into v_limit_mb from public.subscriptions s
    where s.organization_id = new.organization_id and s.status in ('trialing', 'active', 'grace') limit 1;
    select storage_used_bytes into v_used from public.organizations where id = new.organization_id for update;
    if v_limit_mb is not null and v_used + new.size_bytes > v_limit_mb::bigint * 1024 * 1024 then
      raise exception 'Storage quota exceeded for this organization.' using errcode = 'P0001';
    end if;
    update public.organizations set storage_used_bytes = storage_used_bytes + new.size_bytes where id = new.organization_id;
    return new;
  elsif tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null then
    update public.organizations set storage_used_bytes = greatest(0, storage_used_bytes - old.size_bytes) where id = old.organization_id;
  end if;
  return new;
end;
$$;
create trigger attachments_quota before insert or update of deleted_at on public.attachments
  for each row execute function private.attachments_quota();
