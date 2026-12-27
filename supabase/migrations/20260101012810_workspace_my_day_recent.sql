-- My Day's recent changes use a narrowly scoped projection rather than
-- extending the raw Activity column allowlist.
create function public.workspace_my_recent_activities(p_org uuid)
returns table(id uuid,subject text,due_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare
  v_actor uuid := (select auth.uid());
  v_timezone text;
  v_now timestamptz := statement_timestamp();
  v_start timestamptz;
begin
  select o.timezone into v_timezone
  from public.organization_memberships m
  join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org and m.user_id=v_actor and m.status='active' and m.license_key='full';
  if not found or private.crm_can(p_org,'activities','activities.read',v_actor,false) is not true then
    perform private.forbid();
  end if;
  v_start := (((v_now at time zone v_timezone)::date - 6)::timestamp at time zone v_timezone);
  return query
    select a.id,a.subject,a.updated_at
    from public.activities a
    where a.organization_id=p_org and a.owner_id=v_actor and a.deleted_at is null
      and a.status in ('open','in_progress') and a.updated_at>=v_start and a.updated_at<=v_now
    order by a.updated_at desc,a.id;
end;$$;
revoke all on function public.workspace_my_recent_activities(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_my_recent_activities(uuid) to authenticated;
