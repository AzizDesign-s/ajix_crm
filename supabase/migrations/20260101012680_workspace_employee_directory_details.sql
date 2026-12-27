-- Optional organization-specific business identifiers and work contact details.
-- This is independent of Auth identity and personal profile contact data.
create table private.workspace_employee_directory_details (
  organization_id uuid not null,
  membership_id uuid not null,
  employee_code text check(employee_code is null or (char_length(employee_code) between 1 and 64 and employee_code = btrim(employee_code))),
  work_phone text check(work_phone is null or (work_phone ~ '^\+?[0-9 ()-]{7,20}$' and work_phone ~ '[0-9]')),
  revision integer not null default 0 check(revision>=0),
  primary key(organization_id,membership_id),
  foreign key(organization_id,membership_id) references public.organization_memberships(organization_id,id) on delete cascade
);
create unique index workspace_employee_directory_code_unique
  on private.workspace_employee_directory_details(organization_id,lower(employee_code))
  where employee_code is not null;
revoke all on table private.workspace_employee_directory_details from public,anon,authenticated,service_role;

-- Reuse the existing employee card authority. The separate projection does
-- not add contacts to the existing employee card or directory queries.
create function private.workspace_employee_directory_authority(p_org uuid,p_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_card jsonb;
  v_actor public.organization_roles%rowtype;
  v_member public.organization_memberships%rowtype;
  v_visible text[] := array[]::text[];
  v_editable text[] := array[]::text[];
  v_field text;
  v_write boolean;
begin
  v_card := public.workspace_employee_card(p_org,p_member);
  select r.* into v_actor from public.organization_memberships m
    join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
  if not found then perform private.forbid(); end if;
  select * into v_member from public.organization_memberships where organization_id=p_org and id=p_member;
  if not found or v_member.license_key not in ('full','lite') then perform private.forbid(); end if;
  v_write:= v_member.status='active'
    and coalesce((select auth.jwt())->>'aal','')='aal2'
    and private.crm_can(p_org,'team','team.manage',v_member.user_id,true)
    and (v_card->>'scope'='manager' or (v_card->>'scope'='own' and v_actor.is_superuser));
  foreach v_field in array array['employee_code','work_phone'] loop
    if private.workspace_field_visible(p_org,'employee',v_field) is true then
      v_visible:=array_append(v_visible,v_field);
      if v_write and (v_actor.is_superuser or not exists (
        select 1 from public.field_permissions f
        where f.organization_id=p_org and f.role_id=v_actor.id
          and f.entity='employee' and f.field=v_field and f.access in ('read','hidden')
      )) then v_editable:=array_append(v_editable,v_field); end if;
    end if;
  end loop;
  return jsonb_build_object('visible',to_jsonb(v_visible),'editable',to_jsonb(v_editable));
end;
$$;

create function public.workspace_read_employee_directory_details(p_org uuid,p_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_auth jsonb;
  v_profile private.workspace_employee_directory_details%rowtype;
  v_result jsonb := '{}'::jsonb;
begin
  v_auth:=private.workspace_employee_directory_authority(p_org,p_member);
  select * into v_profile from private.workspace_employee_directory_details
  where organization_id=p_org and membership_id=p_member;
  if v_auth->'visible' ? 'employee_code' then v_result:=v_result||jsonb_build_object('employee_code',v_profile.employee_code); end if;
  if v_auth->'visible' ? 'work_phone' then v_result:=v_result||jsonb_build_object('work_phone',v_profile.work_phone); end if;
  return jsonb_build_object('details',v_result,'revision',coalesce(v_profile.revision,0),'editable_fields',v_auth->'editable');
end;
$$;

create function public.workspace_save_employee_directory_details(p_org uuid,p_member uuid,p_patch jsonb,p_revision int)
returns integer language plpgsql security definer set search_path='' as $$
declare
  v_auth jsonb;
  v_profile private.workspace_employee_directory_details%rowtype;
  v_key text;
  v_value text;
  v_code text;
  v_phone text;
  v_changed text[] := array[]::text[];
  v_revision int;
begin
  if p_revision is null or p_revision<0 or jsonb_typeof(p_patch) is distinct from 'object'
    or p_patch='{}'::jsonb or octet_length(p_patch::text)>1000
  then raise exception 'Invalid employee directory entry' using errcode='22023'; end if;
  v_auth:=private.workspace_employee_directory_authority(p_org,p_member);
  if jsonb_array_length(v_auth->'editable')=0 then perform private.forbid(); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,0));
  -- Keep the actor and relevant role stable while rechecking current authority.
  perform 1 from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) for share of m,r;
  perform 1 from public.organization_memberships where organization_id=p_org and id=p_member for update;
  v_auth:=private.workspace_employee_directory_authority(p_org,p_member);
  select * into v_profile from private.workspace_employee_directory_details
  where organization_id=p_org and membership_id=p_member for update;
  v_revision:=coalesce(v_profile.revision,0);
  if p_revision<>v_revision then raise exception 'Employee directory entry changed' using errcode='40001'; end if;
  v_code:=v_profile.employee_code; v_phone:=v_profile.work_phone;
  for v_key,v_value in select key,value from jsonb_each_text(p_patch) loop
    if v_key not in ('employee_code','work_phone') or jsonb_typeof(p_patch->v_key) not in ('string','null')
    then raise exception 'Invalid employee directory field' using errcode='22023'; end if;
    if not (v_auth->'editable' ? v_key) then perform private.forbid(); end if;
    v_value:=nullif(btrim(v_value),'');
    if v_key='employee_code' then
      if char_length(v_value)>64 or v_value ~ '[[:cntrl:]]' then raise exception 'Invalid employee code' using errcode='22023'; end if;
      v_code:=v_value;
    else
      if v_value is not null and (v_value !~ '^\+?[0-9 ()-]{7,20}$' or v_value !~ '[0-9]')
      then raise exception 'Invalid work phone' using errcode='22023'; end if;
      v_phone:=v_value;
    end if;
  end loop;
  if v_code is distinct from v_profile.employee_code then v_changed:=array_append(v_changed,'employee_code'); end if;
  if v_phone is distinct from v_profile.work_phone then v_changed:=array_append(v_changed,'work_phone'); end if;
  if cardinality(v_changed)=0 then return v_revision; end if;
  insert into private.workspace_employee_directory_details(organization_id,membership_id,employee_code,work_phone,revision)
    values(p_org,p_member,v_code,v_phone,v_revision+1)
    on conflict(organization_id,membership_id) do update set
      employee_code=excluded.employee_code,work_phone=excluded.work_phone,revision=excluded.revision;
  perform private.log_audit('organization',p_org,'workspace.employee_directory.updated','organization_memberships',p_member,
    'Employee directory details updated',jsonb_build_object('fields',to_jsonb(v_changed)));
  return v_revision+1;
end;
$$;
revoke all on function private.workspace_employee_directory_authority(uuid,uuid),
  public.workspace_read_employee_directory_details(uuid,uuid),
  public.workspace_save_employee_directory_details(uuid,uuid,jsonb,int)
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_read_employee_directory_details(uuid,uuid),
  public.workspace_save_employee_directory_details(uuid,uuid,jsonb,int) to authenticated;
