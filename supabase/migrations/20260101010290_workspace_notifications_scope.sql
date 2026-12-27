-- Owner-only access, plus an active usable membership for workspace rows.
-- Null organization rows retain existing personal/platform inbox semantics.
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and (organization_id is null or private.is_org_member(organization_id)));

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid()) and (organization_id is null or private.is_org_member(organization_id)))
  with check (user_id = (select auth.uid()) and (organization_id is null or private.is_org_member(organization_id)));

-- Read the fields used by the inbox and update only its read marker.
-- Platform inbox routines remain SECURITY DEFINER and enforce their own policy.
revoke all on table public.notifications from anon, authenticated;
grant select (id, organization_id, user_id, type, title, body, link, read_at, created_at)
  on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
