-- Branch designation is organizational metadata only. It grants no record scope.
create table public.workspace_branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9_-]{2,24}$'),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  address text check (char_length(address) <= 500),
  timezone text not null check (char_length(timezone) <= 80),
  manager_user_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id,id),
  unique(organization_id,code),
  foreign key(organization_id,manager_user_id) references public.organization_memberships(organization_id,user_id)
    on delete set null (manager_user_id)
);
alter table public.workspace_branches enable row level security;
create policy workspace_branches_read on public.workspace_branches for select to authenticated
  using(private.crm_allowed(organization_id,'team','team.read',false));
revoke all on public.workspace_branches from public,anon,authenticated,service_role;
grant select on public.workspace_branches to authenticated;
create trigger workspace_branches_updated_at before update on public.workspace_branches
  for each row execute function private.set_updated_at();

alter table public.organization_memberships add column branch_id uuid;
alter table public.organization_memberships add constraint workspace_member_branch_fk
  foreign key(organization_id,branch_id) references public.workspace_branches(organization_id,id)
  on delete set null (branch_id);
create index workspace_member_branch_idx on public.organization_memberships(organization_id,branch_id);

create function public.save_workspace_branch(p_org uuid,p_id uuid,p_code text,p_name text,p_address text,p_timezone text,p_manager uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not private.crm_allowed(p_org,'team','team.manage',true) then perform private.forbid(); end if;
 if p_code is null or upper(btrim(p_code)) !~ '^[A-Z0-9_-]{2,24}$' or p_name is null or char_length(btrim(p_name)) not between 2 and 120
   or char_length(p_address)>500 or p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone)
 then perform private.fail('Invalid branch details.'); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 insert into private.organization_admin_serialization(organization_id) values (p_org)
   on conflict (organization_id) do update set organization_id = excluded.organization_id;
 if p_manager is not null and not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=p_manager and m.status='active')
 then perform private.fail('Select an active member from this organization.'); end if;
 if p_id is null then
  insert into public.workspace_branches(organization_id,code,name,address,timezone,manager_user_id)
  values(p_org,upper(btrim(p_code)),btrim(p_name),nullif(btrim(p_address),''),p_timezone,p_manager) returning id into v_id;
 else
  update public.workspace_branches set code=upper(btrim(p_code)),name=btrim(p_name),address=nullif(btrim(p_address),''),timezone=p_timezone,manager_user_id=p_manager
  where id=p_id and organization_id=p_org and archived_at is null returning id into v_id;
  if v_id is null then perform private.fail('Branch unavailable.'); end if;
 end if;
 perform private.log_audit('organization',p_org,'workspace.branch_saved','workspace_branches',v_id,null,null);
 return v_id;
end; $$;

create function public.set_workspace_branch_archived(p_org uuid,p_id uuid,p_archived boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.crm_allowed(p_org,'team','team.manage',true) or p_archived is null then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 insert into private.organization_admin_serialization(organization_id) values (p_org)
   on conflict (organization_id) do update set organization_id = excluded.organization_id;
 if p_archived and exists(select 1 from public.organization_memberships where organization_id=p_org and branch_id=p_id and status='active')
 then perform private.fail('Move active members to another branch before archiving.'); end if;
 update public.workspace_branches set archived_at=case when p_archived then now() else null end
 where id=p_id and organization_id=p_org;
 if not found then perform private.fail('Branch unavailable.'); end if;
 perform private.log_audit('organization',p_org,case when p_archived then 'workspace.branch_archived' else 'workspace.branch_restored' end,'workspace_branches',p_id,null,null);
end; $$;

create function public.assign_workspace_member_branch(p_org uuid,p_membership uuid,p_branch uuid)
returns void language plpgsql security definer set search_path='' as $$
declare caller_rank int; caller_super boolean; target_rank int;
begin
 if not private.crm_allowed(p_org,'team','team.manage',true) then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
 insert into private.organization_admin_serialization(organization_id) values (p_org)
   on conflict (organization_id) do update set organization_id = excluded.organization_id;
 select r.rank,r.is_superuser into caller_rank,caller_super from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active';
 select r.rank into target_rank from public.organization_memberships m
 join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.id=p_membership and m.status='active';
 if target_rank is null or caller_rank is null or (not caller_super and target_rank>=caller_rank) then perform private.forbid(); end if;
 if p_branch is not null and not exists(select 1 from public.workspace_branches where organization_id=p_org and id=p_branch and archived_at is null)
 then perform private.fail('Choose an active branch in this organization.'); end if;
 update public.organization_memberships set branch_id=p_branch where id=p_membership and organization_id=p_org and status='active';
 if not found then perform private.forbid(); end if;
 perform private.log_audit('organization',p_org,'workspace.member_branch_changed','organization_memberships',p_membership,null,jsonb_build_object('branch_id',p_branch));
end; $$;
-- Any reactivation must not place a member in an archived branch. This is not a role change.
create function private.guard_workspace_member_branch() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='active' and new.branch_id is not null then
   perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,0));
   insert into private.organization_admin_serialization(organization_id) values (new.organization_id)
     on conflict (organization_id) do update set organization_id = excluded.organization_id;
   if not exists(select 1 from public.workspace_branches where organization_id=new.organization_id and id=new.branch_id and archived_at is null)
   then perform private.fail('Assign an active branch before enabling this employee.'); end if;
 end if;
 return new;
end; $$;
create trigger workspace_membership_branch_guard before insert or update of branch_id,status on public.organization_memberships
for each row execute function private.guard_workspace_member_branch();
revoke all on function private.guard_workspace_member_branch() from public,anon,authenticated,service_role;
revoke all on function public.save_workspace_branch(uuid,uuid,text,text,text,text,uuid),public.set_workspace_branch_archived(uuid,uuid,boolean),public.assign_workspace_member_branch(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_workspace_branch(uuid,uuid,text,text,text,text,uuid),public.set_workspace_branch_archived(uuid,uuid,boolean),public.assign_workspace_member_branch(uuid,uuid,uuid) to authenticated;