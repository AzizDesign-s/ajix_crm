-- Explicit Data API privileges; announcement management and recipient scope remain under RLS.
do $$
begin
  if not coalesce((select relrowsecurity from pg_class where oid = 'public.platform_announcements'::regclass), false)
    or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'platform_announcements'
      and policyname in ('platform_announcements_select', 'platform_announcements_write')) <> 2 then
    raise exception 'Expected row-level policies on public.platform_announcements';
  end if;
end $$;

grant select, insert, delete on public.platform_announcements to authenticated;
grant update (title, body, kind, audience, organization_id, starts_at, ends_at, is_published) on public.platform_announcements to authenticated;
