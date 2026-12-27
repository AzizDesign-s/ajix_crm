-- Discovery is independent of ordinary workspace context and never returns unassigned memberships.
create function public.discover_restricted_workspaces() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce((select auth.jwt())->>'aal','')<>'aal2' or (select auth.uid()) is null
    then perform private.forbid(); end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(w) order by lower(w.name),w.organization_id),'[]'::jsonb) from (
      select o.id as organization_id,o.name,m.license_key,s.id as subscription_id,
        (m.license_key='lite' and coalesce(l.can_update_status,false)
          and private.permission_scope(o.id,'activities.update')='own'::public.record_scope
          and (s.status='active'
           or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
           or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp())))
        ) is true as can_update_tasks
      from public.organization_memberships m
      join public.organizations o on o.id=m.organization_id and o.status='active'
      join public.subscriptions s on s.organization_id=o.id and s.status in ('active','trialing','grace','suspended')
      left join private.workspace_billing_reader_grants b on b.membership_id=m.id
      left join private.workspace_lite_assignment_grants l on l.membership_id=m.id
      where m.user_id=(select auth.uid()) and m.status='active'
        and ((m.license_key='billing' and b.membership_id is not null)
          or (m.license_key='lite' and l.membership_id is not null and s.status <> 'suspended'
             and private.module_enabled(o.id,'activities')
             and private.permission_scope(o.id,'activities.read')='own'::public.record_scope))
      order by lower(o.name),o.id limit 30
    ) w
  );
end;
$$;
revoke all on function public.discover_restricted_workspaces() from public,anon,authenticated,service_role;
grant execute on function public.discover_restricted_workspaces() to authenticated;
