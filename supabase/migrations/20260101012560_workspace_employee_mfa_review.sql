-- Read-only customer administrator MFA enrollment review.
-- Enrollment is account-level verified-factor metadata, not current session assurance.
-- Never reveal factor records, identifiers, types, devices, tokens, login history, or other workspaces.
create function public.workspace_employee_mfa_review(p_org uuid,p_member uuid default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_target public.organization_memberships%rowtype; v_result jsonb;
begin
  perform private.workspace_restricted_inviter_proof(p_org,true);
  if p_member is not null then
    select * into v_target from public.organization_memberships m
      where m.organization_id=p_org and m.id=p_member and m.status='active'
        and m.user_id<>(select auth.uid()) for share nowait;
    if not found then perform private.forbid(); end if;
    return jsonb_build_object('kind','member','verified',exists(
      select 1 from auth.mfa_factors f where f.user_id=v_target.user_id and f.status='verified'
    ));
  end if;
  select jsonb_build_object('kind','summary','total',count(*),
    'verified',count(*) filter(where x.verified),
    'without_verified',count(*) filter(where not x.verified))
    into v_result
    from (
      select exists(select 1 from auth.mfa_factors f where f.user_id=m.user_id and f.status='verified') verified
      from public.organization_memberships m where m.organization_id=p_org and m.status='active'
    ) x;
  return v_result;
end;
$$;
revoke all on function public.workspace_employee_mfa_review(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_employee_mfa_review(uuid,uuid) to authenticated;
