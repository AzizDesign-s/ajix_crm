-- Resend one pending (including lapsed) workspace invitation with a new code.
-- create_org_invitation stays the single authority for role rank, seat reservation and
-- replacing the earlier code. Recipient, role and team come only from the stored invitation.
create function public.workspace_resend_invitation(p_org uuid,p_invite uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.invitations%rowtype; token text;
begin
 if private.crm_allowed(p_org,'team','team.manage',true) is not true then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 if private.crm_allowed(p_org,'team','team.manage',true) is not true then perform private.forbid(); end if;
 select i.* into prior from public.invitations i
  where i.id=p_invite and i.organization_id=p_org and i.kind='organization' for update;
 if not found then perform private.forbid(); end if;
 -- Accepted, revoked and already replaced invitations are never revived.
 if prior.status<>'pending' then return null; end if;
 token:=public.create_org_invitation(p_org,prior.email::text,prior.role_id,prior.team_id,prior.full_name);
 perform private.log_audit('organization',p_org,'invitation.resent','invitations',
  (select i.id from public.invitations i where i.token_hash=private.sha256_hex(token)),null,
  jsonb_build_object('previous_invitation_id',prior.id));
 return jsonb_build_object('token',token,'email',prior.email::text,'full_name',prior.full_name);
end; $$;
revoke all on function public.workspace_resend_invitation(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_resend_invitation(uuid,uuid) to authenticated;
