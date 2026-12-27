-- Workspace photos are served only by authenticated self endpoints.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('workspace-profile-photos','workspace-profile-photos',false,65536,array['image/webp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy workspace_profile_photos_server_only on storage.objects
  as restrictive for all to anon,authenticated
  using (bucket_id <> 'workspace-profile-photos')
  with check (bucket_id <> 'workspace-profile-photos');