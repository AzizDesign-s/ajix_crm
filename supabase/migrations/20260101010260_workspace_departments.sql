-- Department metadata never changes membership roles or record scope.
alter table public.departments
  add column description text check (char_length(description) <= 300),
  add column head_membership_id uuid references public.organization_memberships(id) on delete set null,
  add column archived_at timestamptz;
revoke insert, update, delete on public.departments from authenticated;
drop policy if exists departments_write on public.departments;

create function public.workspace_departments(p_org uuid)
returns table(id uuid,name text,description text,head_membership_id uuid,archived_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.crm_allowed(p_org,'team','team.read',false) then perform private.forbid(); end if;
  return query select d.id,d.name,d.description,d.head_membership_id,d.archived_at
    from public.departments d where d.organization_id=p_org order by (d.archived_at is not null),lower(d.name),d.id;
end;
$$;

create function public.change_workspace_department(
  p_org uuid, p_department uuid, p_action text, p_name text, p_description text, p_head uuid, p_confirm boolean
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_department uuid;
  v_old public.departments%rowtype;
begin
  if not private.crm_allowed(p_org,'team','team.manage',true) then perform private.forbid(); end if;
  if p_action is null or p_action not in ('save','archive','reactivate') or (p_department is null and p_action <> 'save')
  then raise exception 'Invalid department action' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  if not private.crm_allowed(p_org,'team','team.manage',true) then perform private.forbid(); end if;
  if p_department is not null then
    select d.* into v_old from public.departments d where d.id=p_department and d.organization_id=p_org for update;
    if not found then perform private.fail('Department not found.'); end if;
  end if;

  if p_action = 'save' then
    if v_old.archived_at is not null then perform private.fail('Reactivate this department before editing it.'); end if;
    if p_name is null or char_length(btrim(p_name)) not between 1 and 80 or char_length(p_description) > 300 then
      raise exception 'Invalid department name or description' using errcode='22023';
    end if;
    if p_head is not null and not exists (
      select 1 from public.organization_memberships m where m.id=p_head and m.organization_id=p_org and m.status='active'
    ) then perform private.fail('The department head must be an active member of this workspace.'); end if;
    if p_department is null then
      insert into public.departments(organization_id,name,description,head_membership_id)
        values(p_org,btrim(p_name),nullif(btrim(p_description),''),p_head) returning id into v_department;
    else
      update public.departments d set name=btrim(p_name),description=nullif(btrim(p_description),''),head_membership_id=p_head
        where d.id=p_department and d.organization_id=p_org
          and (d.name,d.description,d.head_membership_id) is distinct from (btrim(p_name),nullif(btrim(p_description),''),p_head)
        returning d.id into v_department;
      if not found then return p_department; end if;
    end if;
  else
    if p_confirm is not true then raise exception 'Confirm the department status change' using errcode='22023'; end if;
    update public.departments d set archived_at=case when p_action='archive' then now() else null end
      where d.id=p_department and d.organization_id=p_org
        and ((p_action='archive' and d.archived_at is null) or (p_action='reactivate' and d.archived_at is not null))
      returning d.id into v_department;
    if not found then return p_department; end if;
  end if;
  perform private.log_audit('organization',p_org,
    case when p_department is null then 'department.created' when p_action='save' then 'department.updated'
      when p_action='archive' then 'department.archived' else 'department.reactivated' end,
    'departments',v_department,'Workspace department changed');
  return v_department;
end;
$$;

-- Existing assignments remain intact. A new assignment cannot point to an
-- archived department, including when a direct table/API update is attempted.
create function private.reject_archived_department_assignment()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare v_archived timestamptz;
begin
  if new.department_id is null then return new; end if;
  if tg_op='UPDATE' and new.department_id is not distinct from old.department_id
    and new.organization_id=old.organization_id then return new; end if;
  select d.archived_at into v_archived from public.departments d
    where d.id=new.department_id and d.organization_id=new.organization_id for share;
  if v_archived is not null then perform private.fail('An archived department cannot receive new assignments.'); end if;
  return new;
end;
$$;
create trigger teams_guard_department
before insert or update of organization_id,department_id on public.teams
for each row execute function private.reject_archived_department_assignment();
create trigger memberships_guard_department
before insert or update of organization_id,department_id on public.organization_memberships
for each row execute function private.reject_archived_department_assignment();

revoke all on function private.reject_archived_department_assignment() from public, anon, authenticated;
revoke all on function public.workspace_departments(uuid),
  public.change_workspace_department(uuid,uuid,text,text,text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.workspace_departments(uuid),
  public.change_workspace_department(uuid,uuid,text,text,text,uuid,boolean) to authenticated;
