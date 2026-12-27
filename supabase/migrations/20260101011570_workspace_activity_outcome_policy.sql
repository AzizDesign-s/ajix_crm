-- Activity outcome is the only supported Activity field rule. The existing
-- scoped workspace_activity_detail RPC is the only application read projection.
-- Description remains separate because linked record timelines include it.
alter table public.field_permissions drop constraint field_permissions_entity_check;
alter table public.field_permissions add constraint field_permissions_entity_check
  check (entity in ('lead','contact','company','deal','product','quotation') or (entity='activity' and field='outcome'));

-- Revoke both table and column grants: a column REVOKE alone cannot override a table grant.
-- Restore the explicit 10440 read allowlist and non-sensitive recurrence keys used by the Activity list.
revoke select on public.activities from public,anon,authenticated;
revoke select(outcome) on public.activities from public,anon,authenticated;
grant select(id,organization_id,type,subject,description,status,priority,due_at,start_at,end_at,all_day,owner_id,
  lead_id,contact_id,company_id,deal_id,quotation_id,completed_at,created_at,deleted_at,recurrence,recurrence_parent_id)
  on public.activities to authenticated;

create function private.enforce_activity_outcome_field_rule()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_actor uuid := (select auth.uid()); v_org uuid;
begin
 if v_actor is null then return new; end if;
 if tg_op='INSERT' and new.outcome is null then return new; end if;
 v_org:=case when tg_op='UPDATE' then old.organization_id else new.organization_id end;
 if exists (
   select 1 from public.organization_memberships m
   join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
   join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
   where m.organization_id=v_org and m.user_id=v_actor and m.status='active' and not r.is_superuser
     and f.entity='activity' and f.field='outcome' and f.access in ('read','hidden')
 ) then perform private.forbid('Your role cannot edit Activity outcome.'); end if;
 return new;
end;
$$;

-- The UPDATE trigger fires on assignment, not just actual change, to avoid a
-- restricted caller using success/failure to compare guesses for a hidden value.
create trigger activities_enforce_outcome_rule before insert or update of outcome on public.activities
  for each row execute function private.enforce_activity_outcome_field_rule();
revoke all on function private.enforce_activity_outcome_field_rule() from public,anon,authenticated,service_role;
