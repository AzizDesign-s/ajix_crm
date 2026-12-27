-- Existing four stage requirements must apply to every new stage entry. Historical
-- records in an unchanged stage remain editable even after requirements change.
drop trigger deals_require_stage_expected_close_date on public.deals;
create or replace function private.require_deal_stage_active_contact() returns trigger
language plpgsql security definer set search_path='' as $$
declare required text[]; f text;
begin
 if tg_op='UPDATE' then
   if new.stage_id is not distinct from old.stage_id and new.pipeline_id is not distinct from old.pipeline_id then return new; end if;
 end if;
 select s.required_fields into required from public.pipeline_stages s
 where s.organization_id=new.organization_id and s.pipeline_id=new.pipeline_id and s.id=new.stage_id for share;
 if not found or cardinality(required)=0 then return new; end if;
 -- Check visibility of every enabled criterion before reporting any missing value.
 if auth.uid() is not null then
   foreach f in array required loop
     if f in ('value','expected_close_date','contact_id','company_id') and not private.workspace_field_visible(new.organization_id,'deal',f)
     then raise exception 'Deal stage entry is unavailable for your access.' using errcode='42501'; end if;
   end loop;
 end if;
 if required @> array['value']::text[] and coalesce(new.value,0)<=0
 then perform private.fail('Enter a positive deal value before entering this stage.'); end if;
 if required @> array['expected_close_date']::text[] and (new.expected_close_date is null or not isfinite(new.expected_close_date))
 then raise exception 'Enter an expected close date before entering this stage.' using errcode='23514'; end if;
 if required @> array['contact_id']::text[] then
   perform 1 from public.contacts c where c.organization_id=new.organization_id and c.id=new.contact_id
     and c.deleted_at is null and c.archived_at is null
     and (auth.uid() is null or private.crm_can(new.organization_id,'contacts','contacts.read',c.owner_id,false)) for share;
   if not found then perform private.fail('Link an active contact you can access before entering this stage.'); end if;
 end if;
 if required @> array['company_id']::text[] then
   perform 1 from public.companies c where c.organization_id=new.organization_id and c.id=new.company_id
     and c.deleted_at is null and c.archived_at is null
     and (auth.uid() is null or private.crm_can(new.organization_id,'companies','companies.read',c.owner_id,false)) for share;
   if not found then perform private.fail('Link an active company you can access before entering this stage.'); end if;
 end if;
 return new;
end; $$;

-- Keep unsupported new config keys from becoming misleading nonfunctional rules.
create function private.guard_stage_requirement_keys() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.required_fields is not distinct from old.required_fields then return new; end if;
 if new.required_fields is null or array_position(new.required_fields,null) is not null
 or not new.required_fields <@ array['value','expected_close_date','contact_id','company_id']::text[]
 or cardinality(new.required_fields)<>(select count(distinct x) from unnest(new.required_fields) x)
 then perform private.fail('Invalid stage requirement.'); end if;
 return new;
end; $$;
revoke all on function private.guard_stage_requirement_keys() from public,anon,authenticated,service_role;
create trigger guard_stage_requirement_keys before insert or update of required_fields on public.pipeline_stages
 for each row execute function private.guard_stage_requirement_keys();

create or replace function public.move_deal_stage(
  p_deal_id uuid,
  p_stage_id uuid,
  p_lost_reason text default null,
  p_lost_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals%rowtype;
  v_stage public.pipeline_stages%rowtype;
begin
  select * into v_deal from public.deals d where d.id = p_deal_id and d.deleted_at is null for update;
  if not found then perform private.fail('Deal not found.'); end if;
  if not private.crm_can(v_deal.organization_id, 'deals', 'deals.update', v_deal.owner_id, true) then
    perform private.forbid();
  end if;

  select * into v_stage from public.pipeline_stages s
  where s.id = p_stage_id and s.pipeline_id = v_deal.pipeline_id;
  if not found then perform private.fail('The target stage does not belong to this deal''s pipeline.'); end if;

  if v_stage.id = v_deal.stage_id then
    return jsonb_build_object('id', v_deal.id, 'stage_id', v_deal.stage_id, 'status', v_deal.status, 'unchanged', true);
  end if;

  if v_deal.status <> 'open' and v_stage.kind = 'open' then
    perform private.fail('Closed deals must be reopened before moving to an open stage.');
  end if;

  if v_stage.kind = 'lost' and coalesce(btrim(p_lost_reason), '') = '' then
    perform private.fail('A lost reason is required to mark a deal as lost.');
  end if;

  perform private.allow_workflow('deal_stage');

  update public.deals d set
    stage_id = v_stage.id,
    status = v_stage.kind,
    stage_entered_at = now(),
    won_at = case when v_stage.kind = 'won' then now() else null end,
    lost_at = case when v_stage.kind = 'lost' then now() else null end,
    lost_reason = case when v_stage.kind = 'lost' then btrim(p_lost_reason) else null end,
    lost_reason_notes = case when v_stage.kind = 'lost' then p_lost_notes else null end
  where d.id = v_deal.id;

  insert into public.deal_stage_history (organization_id, deal_id, from_stage_id, to_stage_id, from_status, to_status, seconds_in_previous_stage, changed_by)
  values (v_deal.organization_id, v_deal.id, v_deal.stage_id, v_stage.id, v_deal.status, v_stage.kind,
          extract(epoch from (now() - v_deal.stage_entered_at))::bigint, (select auth.uid()));

  perform private.end_workflow('deal_stage');

  return jsonb_build_object('id', v_deal.id, 'stage_id', v_stage.id, 'status', v_stage.kind, 'unchanged', false);
end;
$$;
