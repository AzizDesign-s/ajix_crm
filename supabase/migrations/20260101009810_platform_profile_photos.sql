-- Profile photos are served only by the app's authenticated self endpoints.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('platform-profile-photos', 'platform-profile-photos', false, 65536, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Guard this bucket even if another workflow has broad permissive Storage policies.
drop policy if exists platform_profile_photos_server_only on storage.objects;
create policy platform_profile_photos_server_only on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'platform-profile-photos')
  with check (bucket_id <> 'platform-profile-photos');
