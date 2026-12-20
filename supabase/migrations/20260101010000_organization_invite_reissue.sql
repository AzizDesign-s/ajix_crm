-- Rotate one live invitation; no delivery service. Any failure rolls back the old revocation.
create function public.platform_reissue_organization_invite(p_org uuid,p_invite uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  prior public.invitations%rowtype;
  replacement_id uuid;
  replacement_token text;
begin
  perform private.require_platform_invitation_management();
  if not exists (select 1 from public.organizations o where o.id=p_org and o.status='active') then return null; end if;

  select i.* into prior from public.invitations i
  where i.id=p_invite and i.organization_id=p_org and i.kind='organization'
  for update;
  if not found or prior.status <> 'pending' or prior.expires_at <= clock_timestamp() then return null; end if;

  if exists (
    select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
    where m.organization_id=p_org and m.status='active' and lower(u.email)=lower(prior.email::text)
  ) then return null; end if;

  replacement_token := private.random_token(32);
  update public.invitations set status='revoked' where id=prior.id;
  insert into public.invitations(kind,organization_id,email,full_name,role_id,team_id,token_hash,invited_by)
  values('organization',p_org,prior.email,prior.full_name,prior.role_id,prior.team_id,
    private.sha256_hex(replacement_token),(select auth.uid())) returning id into replacement_id;
  perform private.log_audit('platform',p_org,'invitation.reissued','invitations',replacement_id,null,
    jsonb_build_object('previous_invitation_id',prior.id));
  return replacement_token;
end;
$$;
revoke all on function public.platform_reissue_organization_invite(uuid,uuid) from public,anon,authenticated;
grant execute on function public.platform_reissue_organization_invite(uuid,uuid) to authenticated;
