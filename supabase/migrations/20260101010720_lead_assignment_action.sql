-- Ownership changes require a separate action grant on the ordinary Leads API.
-- Use the effective database writer, not a caller-controlled JWT/workflow setting.
create function private.enforce_lead_owner_action()
returns trigger
language plpgsql volatile security invoker set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_trusted boolean := current_user = 'service_role' or current_user = pg_get_userbyid(
    (select c.relowner from pg_class c where c.oid=tg_relid)
  );
begin
  if tg_op='UPDATE' and new.owner_id is not distinct from old.owner_id
    and new.organization_id=old.organization_id then return new; end if;

  -- Intake can create an unassigned record if it has no eligible default owner.
  if v_trusted and new.owner_id is null then return new; end if;
  if not v_trusted and tg_op='INSERT' and new.owner_id=v_actor then return new; end if;
  if new.owner_id is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id=new.organization_id and m.user_id=new.owner_id and m.status='active'
      and (v_trusted or m.license_key='full')
  ) then perform private.fail('Select an eligible active member of this workspace.'); end if;

  -- Existing audited SECURITY DEFINER workflows perform their own authorization
  -- (automation, provider intake, Team reassignment and atomic offboarding).
  if v_trusted then return new; end if;
  if v_actor is null
    or not private.crm_can(new.organization_id,'leads','leads.assign',new.owner_id,true)
    or (tg_op='UPDATE' and not private.crm_can(old.organization_id,'leads','leads.assign',old.owner_id,true))
  then perform private.forbid(); end if;
  return new;
end;
$$;

revoke all on function private.enforce_lead_owner_action() from public,anon,authenticated;
-- Runs after leads_before_write supplies a default owner on create.
create trigger zz_leads_guard_owner_action
before insert or update of owner_id,organization_id on public.leads
for each row execute function private.enforce_lead_owner_action();
