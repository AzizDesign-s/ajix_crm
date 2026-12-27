-- Welcome progress is personal to the authenticated membership, never global.
create table private.workspace_employee_welcome (
  membership_id uuid primary key references public.organization_memberships(id) on delete cascade,
  status text not null check (status in ('pending','skipped','completed')),
  updated_at timestamptz not null default now()
);
alter table private.workspace_employee_welcome enable row level security;
revoke all on private.workspace_employee_welcome from public, anon, authenticated;

create function public.read_workspace_employee_welcome(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_member uuid; v_license text; v_status text;
begin
  if (select auth.uid()) is null or not private.org_can_read(p_org) then perform private.forbid(); end if;
  select m.id,m.license_key into v_member,v_license from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active';
  if not found then perform private.forbid(); end if;
  if v_license <> 'full' then return jsonb_build_object('license',v_license,'status',null); end if;
  select w.status into v_status from private.workspace_employee_welcome w where w.membership_id=v_member;
  return jsonb_build_object('license',v_license,'status',coalesce(v_status,'pending'));
end;
$$;

create function public.set_workspace_employee_welcome(p_org uuid,p_status text)
returns void language plpgsql volatile security definer set search_path='' as $$
declare v_member uuid;
begin
  if (select auth.uid()) is null or not private.org_can_read(p_org) then perform private.forbid(); end if;
  if p_status is null or p_status not in ('pending','skipped','completed')
    then raise exception 'Invalid welcome status' using errcode='22023'; end if;
  select m.id into v_member from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
    for share;
  if not found or not private.org_can_read(p_org) then perform private.forbid(); end if;
  insert into private.workspace_employee_welcome as w (membership_id,status)
    values(v_member,p_status)
    on conflict (membership_id) do update set status=excluded.status,updated_at=now()
    where w.status is distinct from excluded.status;
end;
$$;
revoke all on function public.read_workspace_employee_welcome(uuid),public.set_workspace_employee_welcome(uuid,text)
  from public, anon, authenticated;
grant execute on function public.read_workspace_employee_welcome(uuid),public.set_workspace_employee_welcome(uuid,text)
  to authenticated;
