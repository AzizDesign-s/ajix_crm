create table private.workspace_task_repeats (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  original_id uuid not null,
  next_id uuid not null,
  primary key (organization_id,original_id)
);
alter table private.workspace_task_repeats enable row level security;
revoke all on private.workspace_task_repeats from public,anon,authenticated,service_role;

create function public.workspace_repeat_task(p_org uuid,p_original uuid,p_due timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  original public.activities%rowtype;
  next_id uuid;
begin
  if actor is null
    or private.crm_allowed(p_org,'activities','activities.read',false) is not true
    or private.crm_allowed(p_org,'activities','activities.create',true) is not true
    or not exists(select 1 from public.organization_memberships
      where organization_id=p_org and user_id=actor and status='active' and license_key='full') then
    perform private.forbid();
  end if;
  select * into original from public.activities
   where id=p_original and organization_id=p_org and owner_id=actor and deleted_at is null
     and type='task' and status='completed'
     and lead_id is null and contact_id is null and company_id is null and deal_id is null and quotation_id is null
     and recurrence is null and recurrence_parent_id is null for update;
  if not found then perform private.forbid(); end if;
  -- Locking the same original task serializes repeats; a deleted child still counts.
  if exists (select 1 from private.workspace_task_repeats where organization_id=p_org and original_id=p_original) then
    return 'already_created';
  end if;
  if p_due is null or p_due<=clock_timestamp() or p_due>clock_timestamp()+interval '2 years' then
    raise exception 'Invalid repeat due date' using errcode='22023';
  end if;
  insert into public.activities(organization_id,type,subject,description,priority,status,due_at,owner_id,created_by)
    values (p_org,'task',original.subject,original.description,original.priority,'open',p_due,actor,actor)
    returning id into next_id;
  insert into private.workspace_task_repeats(organization_id,original_id,next_id) values(p_org,p_original,next_id);
  perform private.log_audit('organization',p_org,'activity.task_repeated','activities',next_id,null,
      jsonb_build_object('original_id',p_original));
  return 'created';
end;
$$;
revoke all on function public.workspace_repeat_task(uuid,uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.workspace_repeat_task(uuid,uuid,timestamptz) to authenticated;
