-- Allow approved platform staff to revoke one outstanding organization invite.
create function private.require_platform_invitation_management()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('organizations.read')
    or not private.has_platform_permission('organizations.manage')
    or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2'
  then perform private.forbid(); end if;
end;
$$;
revoke all on function private.require_platform_invitation_management() from public, anon, authenticated;

create function public.platform_pending_organization_invites(p_org uuid)
returns table(invite_id uuid, role_name text, recipient_hint text, created_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_invitation_management();
  return query select i.id, r.name,
    left(split_part(i.email::text, '@', 1), 1) || '***@' || left(split_part(i.email::text, '@', 2), 1) || '***',
    i.created_at, i.expires_at
  from public.invitations i join public.organization_roles r on r.id=i.role_id and r.organization_id=p_org
  where i.kind='organization' and i.organization_id=p_org and i.status='pending' and i.expires_at > now()
  order by i.created_at desc, i.id limit 20;
end;
$$;

create function public.platform_revoke_organization_invite(p_org uuid, p_invite uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_invitation_management();
  -- UPDATE locks the same row as acceptance. Competing changes are rechecked
  -- after the lock, so an already accepted or revoked invitation is untouched.
  update public.invitations i set status='revoked'
  where i.id=p_invite and i.kind='organization' and i.organization_id=p_org
    and i.status='pending' and i.expires_at > statement_timestamp();
  if not found then return false; end if;
  perform private.log_audit('platform',p_org,'invitation.revoked','invitations',p_invite,null,
    jsonb_build_object('status', 'revoked'));
  return true;
end;
$$;
revoke all on function public.platform_pending_organization_invites(uuid), public.platform_revoke_organization_invite(uuid,uuid) from public, anon, authenticated;
grant execute on function public.platform_pending_organization_invites(uuid), public.platform_revoke_organization_invite(uuid,uuid) to authenticated;
