-- Existing rows retain Full; the existing subscription user_limit stays a pooled cap.
alter table public.organization_memberships add column license_key text not null default 'full' check (license_key in ('full','lite','billing'));
alter table public.invitations add column license_key text not null default 'full' check (license_key in ('full','lite','billing'));
create index invitations_org_pending_seats_idx on public.invitations(organization_id,expires_at) where kind='organization' and status='pending';

-- A persistent per-organization write fences stale transaction snapshots.
-- At REPEATABLE READ/SERIALIZABLE, conflicting generation writes fail with 40001.
create table private.organization_seat_generations (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  generation bigint not null default 0
);
alter table private.organization_seat_generations enable row level security;
revoke all on private.organization_seat_generations from public,anon,authenticated,service_role;
create function private.advance_organization_seat_generation(p_org uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  insert into private.organization_seat_generations as old(organization_id) values (p_org)
  on conflict (organization_id) do update set generation=old.generation+1;
end;
$$;
revoke all on function private.advance_organization_seat_generation(uuid) from public,anon,authenticated,service_role;

create function private.assert_organization_seat_capacity(p_org uuid,p_skip uuid,p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare cap int; used bigint;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 select user_limit into cap from public.subscriptions where organization_id=p_org and status in ('trialing','active','grace','suspended');
 if cap is null then return; end if;
 select (select count(*) from public.organization_memberships where organization_id=p_org and status='active') +
 (select count(distinct lower(i.email::text)) from public.invitations i
  where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.expires_at>clock_timestamp()
    and i.id is distinct from p_skip and lower(i.email::text) is distinct from p_email
    and not exists (select 1 from public.organization_memberships m join auth.users u on m.user_id=u.id
      where m.organization_id=p_org and m.status='active' and lower(u.email)=lower(i.email::text))) into used;
 if used>=cap then raise exception 'Seat limit reached (% of % users including reserved seats).',used,cap using errcode='P0001'; end if;
end;
$$;
create or replace function private.enforce_seat_limit()
returns trigger language plpgsql security definer set search_path='' as $$
declare email text;
begin
 if new.status<>'active' then return new; end if;
 if tg_op='UPDATE' and old.status='active' and old.organization_id=new.organization_id then return new; end if;
 perform private.advance_organization_seat_generation(new.organization_id);
 if tg_op='INSERT' and exists(select 1 from public.organization_memberships m where m.organization_id=new.organization_id and m.user_id=new.user_id and m.status='active') then return new; end if;
 select lower(u.email) into email from auth.users u where u.id=new.user_id;
 perform private.assert_organization_seat_capacity(new.organization_id,null,email);
 return new;
end;
$$;
drop trigger organization_memberships_seat_limit on public.organization_memberships;
create trigger organization_memberships_seat_limit before insert or update of status,organization_id on public.organization_memberships for each row execute function private.enforce_seat_limit();

create function private.enforce_invitation_seat_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind<>'organization' or new.organization_id is null or new.status<>'pending' or new.expires_at<=clock_timestamp() then return new; end if;
 perform private.advance_organization_seat_generation(new.organization_id);
 if exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
 where m.organization_id=new.organization_id and m.status='active' and lower(u.email)=lower(new.email::text)) then return new; end if;
 perform private.assert_organization_seat_capacity(new.organization_id,new.id,lower(new.email::text));
 return new;
end;
$$;
create trigger organization_invitation_seat_reservation before insert or update of status,email,expires_at,organization_id on public.invitations for each row execute function private.enforce_invitation_seat_reservation();

-- Downgrades serialize with allocation without deactivating existing memberships.
create function private.lock_subscription_seat_capacity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
   if exists(select 1 from public.organizations where id=old.organization_id) then
     perform private.advance_organization_seat_generation(old.organization_id);
   end if;
   return old;
 end if;
 perform private.advance_organization_seat_generation(new.organization_id); return new;
end;
$$;
create trigger subscription_seat_capacity_lock before insert or update of status,user_limit or delete on public.subscriptions
for each row execute function private.lock_subscription_seat_capacity();
revoke all on function private.assert_organization_seat_capacity(uuid,uuid,text),
 private.enforce_invitation_seat_reservation(),private.lock_subscription_seat_capacity() from public,anon,authenticated;

create or replace function private.create_invitation_row(
  p_kind text, p_org uuid, p_email text, p_full_name text, p_role uuid, p_platform_role uuid, p_team uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.random_token(32);
begin
  if p_kind='organization' and p_org is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  end if;
  update public.invitations set status = 'revoked'
  where status = 'pending' and email = lower(btrim(p_email))::extensions.citext
    and coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid);

  insert into public.invitations (kind, organization_id, email, full_name, role_id, platform_role_id, team_id, token_hash, invited_by)
  values (p_kind, p_org, lower(btrim(p_email)), p_full_name, p_role, p_platform_role, p_team, private.sha256_hex(v_token), (select auth.uid()));
  return v_token;
end;
$$;

create or replace function public.accept_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invitations%rowtype;
  v_uid uuid := (select auth.uid());
  v_email text;
begin
  if v_uid is null then perform private.forbid('Sign in to accept this invitation.'); end if;
  select * into v_inv from public.invitations i where i.token_hash = private.sha256_hex(p_token);
  if not found then perform private.fail('Invitation not found.'); end if;
  if v_inv.kind = 'organization' then
    perform pg_advisory_xact_lock(hashtextextended(v_inv.organization_id::text,0));
  end if;
  select * into v_inv from public.invitations i where i.id=v_inv.id for update;
  if not found then perform private.fail('Invitation not found.'); end if;
  if v_inv.status <> 'pending' then perform private.fail('This invitation is no longer valid.'); end if;
  if v_inv.expires_at <= clock_timestamp() then
    update public.invitations set status = 'expired' where id = v_inv.id;
    perform private.fail('This invitation has expired. Ask your administrator to send a new one.');
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  if lower(v_email) is distinct from lower(v_inv.email::text) then
    perform private.forbid('This invitation was sent to a different email address.');
  end if;

  if v_inv.kind = 'organization' then
    insert into public.organization_memberships (organization_id, user_id, role_id, team_id, status, invited_by, joined_at, license_key)
    values (v_inv.organization_id, v_uid, v_inv.role_id, v_inv.team_id, 'active', v_inv.invited_by, now(), v_inv.license_key)
    on conflict (organization_id, user_id) do update
      set status = 'active', role_id = excluded.role_id, team_id = excluded.team_id, joined_at = now(), deactivated_at = null,
      license_key = case when organization_memberships.status='active' then organization_memberships.license_key else excluded.license_key end;
    update public.organizations set owner_user_id = coalesce(owner_user_id, v_uid)
    where id = v_inv.organization_id
      and exists (select 1 from public.organization_roles r where r.id = v_inv.role_id and r.is_superuser);
  else
    insert into public.platform_users (user_id, role_id, status, invited_by)
    values (v_uid, v_inv.platform_role_id, 'active', v_inv.invited_by)
    on conflict (user_id) do update set role_id = excluded.role_id, status = 'active', deactivated_at = null;
  end if;

  update public.profiles set full_name = coalesce(full_name, v_inv.full_name) where id = v_uid;
  update public.invitations set status = 'accepted', accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  perform private.log_audit(case when v_inv.kind = 'organization' then 'organization' else 'platform' end,
    v_inv.organization_id, 'invitation.accepted', 'invitations', v_inv.id, v_inv.email::text, null);
  return jsonb_build_object('kind', v_inv.kind, 'organization_id', v_inv.organization_id);
end;
$$;

-- Rotate one live invitation; no delivery service. Any failure rolls back the old revocation.
create or replace function public.platform_reissue_organization_invite(p_org uuid,p_invite uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  prior public.invitations%rowtype;
  replacement_id uuid;
  replacement_token text;
begin
  perform private.require_platform_invitation_management();
  if not exists (select 1 from public.organizations o where o.id=p_org and o.status='active') then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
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
  insert into public.invitations(kind,organization_id,email,full_name,role_id,team_id,token_hash,invited_by,license_key)
  values('organization',p_org,prior.email,prior.full_name,prior.role_id,prior.team_id,
    private.sha256_hex(replacement_token),(select auth.uid()),prior.license_key) returning id into replacement_id;
  perform private.log_audit('platform',p_org,'invitation.reissued','invitations',replacement_id,null,
    jsonb_build_object('previous_invitation_id',prior.id));
  return replacement_token;
end;
$$;
revoke all on function public.platform_reissue_organization_invite(uuid,uuid) from public,anon,authenticated;
grant execute on function public.platform_reissue_organization_invite(uuid,uuid) to authenticated;
