-- Preserve profile visibility without exposing the underlying membership table.
create or replace function private.shares_active_membership_with_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships mine
    join public.organization_memberships theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid())
      and mine.status = 'active'
      and theirs.user_id = p_profile_id
  )
$$;

revoke execute on function private.shares_active_membership_with_profile(uuid) from public, anon;
grant execute on function private.shares_active_membership_with_profile(uuid) to authenticated;

alter policy profiles_select on public.profiles
  using (
    id = (select auth.uid())
    or private.is_platform_user()
    or private.shares_active_membership_with_profile(id)
  );
