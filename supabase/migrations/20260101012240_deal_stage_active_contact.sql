-- Existing Linked contact stage setting now governs every entry path.
create function private.require_deal_stage_active_contact() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.stage_id is not distinct from old.stage_id and new.pipeline_id is not distinct from old.pipeline_id then return new; end if;
 end if;
 if not exists(select 1 from public.pipeline_stages s
   where s.organization_id=new.organization_id and s.pipeline_id=new.pipeline_id and s.id=new.stage_id
     and s.required_fields @> array['contact_id']::text[]) then return new; end if;
 if (select auth.uid()) is not null and not coalesce(private.workspace_field_visible(new.organization_id,'deal','contact_id'),false) then
   raise exception 'Deal stage entry is unavailable for your access.' using errcode='42501';
 end if;
 if not exists(select 1 from public.contacts c where c.organization_id=new.organization_id and c.id=new.contact_id
    and c.deleted_at is null and ((select auth.uid()) is null or private.crm_can(new.organization_id,'contacts','contacts.read',c.owner_id,false))) then
   perform private.fail('Link an active contact you can access before entering this stage.');
 end if;
 return new;
end;
$$;
revoke all on function private.require_deal_stage_active_contact() from public,anon,authenticated,service_role;
create trigger deals_require_stage_active_contact before insert or update of stage_id,pipeline_id on public.deals
for each row execute function private.require_deal_stage_active_contact();

-- Record only the fact that a stage requirement changed; no deal/contact details.
create function private.audit_deal_stage_contact_requirement()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (case when tg_op='INSERT' then false else old.required_fields @> array['contact_id']::text[] end)
    is distinct from (new.required_fields @> array['contact_id']::text[]) then
   perform private.log_audit('organization',new.organization_id,'deal_stage.contact_requirement_changed','pipeline_stages',new.id,null,
     jsonb_build_object('required',new.required_fields @> array['contact_id']::text[]));
 end if;
 return null;
end;
$$;
revoke all on function private.audit_deal_stage_contact_requirement() from public,anon,authenticated,service_role;
create trigger deal_stage_contact_requirement_audit after insert or update of required_fields on public.pipeline_stages
for each row execute function private.audit_deal_stage_contact_requirement();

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
  v_field text;
  v_missing text[] := '{}';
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

  foreach v_field in array v_stage.required_fields loop
    if (v_field = 'value' and coalesce(v_deal.value, 0) = 0)
       or (v_field = 'expected_close_date' and v_deal.expected_close_date is null)
       or (v_field = 'company_id' and v_deal.company_id is null) then
      v_missing := v_missing || v_field;
    end if;
  end loop;
  if cardinality(v_missing) > 0 then
    perform private.fail('This stage requires: ' || array_to_string(v_missing, ', '));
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
