-- AJIX CRM — 0500 CRM workflows: guards, duplicate detection, audit trail,
-- lead conversion, deal stage transitions, quotation state machines.

create or replace function private.forbid(message text default 'You do not have permission to perform this action.')
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', message using errcode = '42501';
end;
$$;

create or replace function private.fail(message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', message using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- Generic audit trigger
-- ---------------------------------------------------------------------------

create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text := coalesce(tg_argv[0], 'organization');
  v_entity text := coalesce(tg_argv[1], tg_table_name);
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_org uuid;
  v_id uuid;
begin
  if private.workflow_allowed('purge') then
    return coalesce(new, old);
  end if;
  if v_row ? 'organization_id' then
    v_org := (v_row ->> 'organization_id')::uuid;
  elsif tg_table_name = 'organizations' then
    v_org := (v_row ->> 'id')::uuid;
  end if;
  v_id := case when v_row ? 'id' then (v_row ->> 'id')::uuid
               when v_row ? 'user_id' then (v_row ->> 'user_id')::uuid
               else null end;

  if tg_op = 'UPDATE' then
    for v_key in select jsonb_object_keys(v_new) loop
      continue when v_key in ('updated_at', 'updated_by', 'full_name', 'email_normalized', 'phone_normalized', 'balance_due');
      if v_new -> v_key is distinct from v_old -> v_key then
        v_changes := v_changes || jsonb_build_object(
          v_key,
          case when v_key like '%ciphertext%' or v_key like '%token%' then jsonb_build_object('from', '[redacted]', 'to', '[redacted]')
               else jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key) end
        );
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  end if;

  insert into public.audit_logs (scope, organization_id, actor_id, actor_type, action, entity_type, entity_id, changes)
  values (
    v_scope,
    v_org,
    (select auth.uid()),
    case when (select auth.uid()) is null then 'system'
         when private.is_platform_user() then 'platform'
         else 'user' end,
    v_entity || '.' || lower(tg_op),
    v_entity,
    v_id,
    case when tg_op = 'UPDATE' then v_changes else null end
  );
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Leads: default status, qualification timestamps, conversion guard
-- ---------------------------------------------------------------------------

create or replace function private.leads_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_old_category text;
begin
  if tg_op = 'INSERT' then
    if new.status_id is null then
      select s.id into new.status_id from public.lead_statuses s
      where s.organization_id = new.organization_id and s.is_default limit 1;
    end if;
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    new.owner_id := coalesce(new.owner_id, (select auth.uid()));
  else
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;

  select s.category into v_category from public.lead_statuses s
  where s.id = new.status_id and s.organization_id = new.organization_id;

  if tg_op = 'UPDATE' and new.status_id is distinct from old.status_id then
    select s.category into v_old_category from public.lead_statuses s where s.id = old.status_id;
    if (v_category = 'converted' or v_old_category = 'converted') and not private.workflow_allowed('lead_conversion') then
      perform private.fail('Converted status can only be set by the lead conversion workflow.');
    end if;
  elsif tg_op = 'INSERT' and v_category = 'converted' then
    perform private.fail('New leads cannot start in a converted status.');
  end if;

  if v_category = 'qualified' and new.qualified_at is null then
    new.qualified_at := now();
  end if;
  return new;
end;
$$;
create trigger leads_before_write before insert or update on public.leads
  for each row execute function private.leads_before_write();

-- Generic created_by / updated_by stamping for other CRM tables.
create or replace function private.stamp_actor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    if to_jsonb(new) ? 'owner_id' then
      new.owner_id := coalesce(new.owner_id, (select auth.uid()));
    end if;
  else
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;
  return new;
end;
$$;
create trigger contacts_stamp before insert or update on public.contacts for each row execute function private.stamp_actor();
create trigger companies_stamp before insert or update on public.companies for each row execute function private.stamp_actor();
create trigger products_stamp before insert or update on public.products for each row execute function private.stamp_actor();
create trigger activities_stamp before insert or update on public.activities for each row execute function private.stamp_actor();

-- ---------------------------------------------------------------------------
-- Duplicate detection (never merges automatically)
-- ---------------------------------------------------------------------------

create or replace function private.detect_lead_duplicates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone_tail text := right(new.phone_normalized, 9);
begin
  if new.deleted_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.email_normalized is not distinct from old.email_normalized
     and new.phone_normalized is not distinct from old.phone_normalized then
    return new;
  end if;
  if new.email_normalized is null and (v_phone_tail is null or length(v_phone_tail) < 7) then
    return new;
  end if;

  insert into public.duplicate_candidates (organization_id, record_type, record_id, match_type, match_id, reasons, score)
  select new.organization_id, 'lead', new.id, 'lead', l.id,
         array_remove(array[
           case when new.email_normalized is not null and l.email_normalized = new.email_normalized then 'email' end,
           case when v_phone_tail is not null and right(l.phone_normalized, 9) = v_phone_tail then 'phone' end
         ], null),
         case when new.email_normalized is not null and l.email_normalized = new.email_normalized
                   and v_phone_tail is not null and right(l.phone_normalized, 9) = v_phone_tail then 100
              when new.email_normalized is not null and l.email_normalized = new.email_normalized then 90
              else 70 end
  from public.leads l
  where l.organization_id = new.organization_id
    and l.id <> new.id
    and l.deleted_at is null
    and (
      (new.email_normalized is not null and l.email_normalized = new.email_normalized)
      or (v_phone_tail is not null and length(v_phone_tail) >= 7 and right(l.phone_normalized, 9) = v_phone_tail)
    )
  on conflict do nothing;

  insert into public.duplicate_candidates (organization_id, record_type, record_id, match_type, match_id, reasons, score)
  select new.organization_id, 'lead', new.id, 'contact', c.id,
         array_remove(array[
           case when new.email_normalized is not null and c.email_normalized = new.email_normalized then 'email' end,
           case when v_phone_tail is not null and right(c.phone_normalized, 9) = v_phone_tail then 'phone' end
         ], null),
         case when new.email_normalized is not null and c.email_normalized = new.email_normalized then 90 else 70 end
  from public.contacts c
  where c.organization_id = new.organization_id
    and c.deleted_at is null
    and (
      (new.email_normalized is not null and c.email_normalized = new.email_normalized)
      or (v_phone_tail is not null and length(v_phone_tail) >= 7 and right(c.phone_normalized, 9) = v_phone_tail)
    )
  on conflict do nothing;

  return new;
end;
$$;
create trigger leads_detect_duplicates after insert or update of email, phone on public.leads
  for each row execute function private.detect_lead_duplicates();

-- ---------------------------------------------------------------------------
-- Deals: stage validation and guarded transitions
-- ---------------------------------------------------------------------------

create or replace function private.deals_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage public.pipeline_stages%rowtype;
begin
  select * into v_stage from public.pipeline_stages s
  where s.id = new.stage_id and s.pipeline_id = new.pipeline_id and s.organization_id = new.organization_id;
  if not found then
    perform private.fail('The selected stage does not belong to the selected pipeline.');
  end if;

  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    new.owner_id := coalesce(new.owner_id, (select auth.uid()));
    new.status := v_stage.kind;
    new.stage_entered_at := now();
    if v_stage.kind = 'won' then new.won_at := now(); end if;
    if v_stage.kind = 'lost' then
      if new.lost_reason is null then perform private.fail('A lost reason is required.'); end if;
      new.lost_at := now();
    end if;
    return new;
  end if;

  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if (new.stage_id is distinct from old.stage_id
      or new.pipeline_id is distinct from old.pipeline_id
      or new.status is distinct from old.status
      or new.won_at is distinct from old.won_at
      or new.lost_at is distinct from old.lost_at)
     and not private.workflow_allowed('deal_stage') then
    perform private.fail('Deal stages and outcomes must be changed through the pipeline workflow.');
  end if;
  return new;
end;
$$;
create trigger deals_before_write before insert or update on public.deals
  for each row execute function private.deals_before_write();

create or replace function private.deals_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.deal_stage_history (organization_id, deal_id, from_stage_id, to_stage_id, from_status, to_status, changed_by)
  values (new.organization_id, new.id, null, new.stage_id, null, new.status, (select auth.uid()));
  return new;
end;
$$;
create trigger deals_after_insert after insert on public.deals
  for each row execute function private.deals_after_insert();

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
       or (v_field = 'contact_id' and v_deal.contact_id is null)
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

create or replace function public.reopen_deal(p_deal_id uuid, p_stage_id uuid)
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
  if v_deal.status = 'open' then perform private.fail('Deal is already open.'); end if;
  select * into v_stage from public.pipeline_stages s
  where s.id = p_stage_id and s.pipeline_id = v_deal.pipeline_id and s.kind = 'open';
  if not found then perform private.fail('Choose an open stage in the same pipeline.'); end if;

  perform private.allow_workflow('deal_stage');
  update public.deals d set stage_id = v_stage.id, status = 'open', stage_entered_at = now(),
    won_at = null, lost_at = null, lost_reason = null, lost_reason_notes = null
  where d.id = v_deal.id;

  insert into public.deal_stage_history (organization_id, deal_id, from_stage_id, to_stage_id, from_status, to_status, seconds_in_previous_stage, changed_by)
  values (v_deal.organization_id, v_deal.id, v_deal.stage_id, v_stage.id, v_deal.status, 'open',
          extract(epoch from (now() - v_deal.stage_entered_at))::bigint, (select auth.uid()));
  perform private.log_audit('organization', v_deal.organization_id, 'deal.reopened', 'deals', v_deal.id, null, null);
  perform private.end_workflow('deal_stage');
  return jsonb_build_object('id', v_deal.id, 'stage_id', v_stage.id, 'status', 'open');
end;
$$;

-- ---------------------------------------------------------------------------
-- Lead conversion (transactional + idempotent)
-- ---------------------------------------------------------------------------

create or replace function public.convert_lead(p_lead_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead public.leads%rowtype;
  v_existing public.lead_conversions%rowtype;
  v_org uuid;
  v_contact_id uuid;
  v_company_id uuid;
  v_deal_id uuid;
  v_pipeline_id uuid;
  v_stage_id uuid;
  v_status_id uuid;
  v_contact jsonb := coalesce(p_payload -> 'contact', '{}'::jsonb);
  v_company jsonb := coalesce(p_payload -> 'company', '{}'::jsonb);
  v_deal jsonb := coalesce(p_payload -> 'deal', '{}'::jsonb);
begin
  select * into v_lead from public.leads l where l.id = p_lead_id for update;
  if not found then perform private.fail('Lead not found.'); end if;
  v_org := v_lead.organization_id;

  if not private.crm_can(v_org, 'leads', 'leads.convert', v_lead.owner_id, true) then
    perform private.forbid('You do not have permission to convert this lead.');
  end if;

  select * into v_existing from public.lead_conversions c where c.lead_id = v_lead.id;
  if found then
    return jsonb_build_object('lead_id', v_lead.id, 'contact_id', v_existing.contact_id, 'company_id', v_existing.company_id,
                              'deal_id', v_existing.deal_id, 'already_converted', true);
  end if;
  if v_lead.deleted_at is not null or v_lead.archived_at is not null then
    perform private.fail('Archived or deleted leads cannot be converted.');
  end if;

  -- Company (optional)
  if p_payload ->> 'company_mode' = 'existing' then
    select c.id into v_company_id from public.companies c
    where c.id = (p_payload ->> 'company_id')::uuid and c.organization_id = v_org and c.deleted_at is null
      and private.crm_can(v_org, 'companies', 'companies.read', c.owner_id, false);
    if v_company_id is null then perform private.fail('Selected company was not found.'); end if;
  elsif p_payload ->> 'company_mode' = 'new' then
    if not private.crm_can(v_org, 'companies', 'companies.create', v_lead.owner_id, true) then
      perform private.forbid('You cannot create companies.');
    end if;
    insert into public.companies (organization_id, name, website, owner_id)
    values (v_org, coalesce(nullif(btrim(v_company ->> 'name'), ''), v_lead.company_name, v_lead.full_name),
            coalesce(v_company ->> 'website', v_lead.website), v_lead.owner_id)
    returning id into v_company_id;
  end if;

  -- Contact (required)
  if p_payload ->> 'contact_mode' = 'existing' then
    select c.id into v_contact_id from public.contacts c
    where c.id = (p_payload ->> 'contact_id')::uuid and c.organization_id = v_org and c.deleted_at is null
      and private.crm_can(v_org, 'contacts', 'contacts.read', c.owner_id, false);
    if v_contact_id is null then perform private.fail('Selected contact was not found.'); end if;
    if v_company_id is not null then
      update public.contacts set company_id = v_company_id where id = v_contact_id and company_id is null;
    end if;
  elsif p_payload ->> 'contact_mode' = 'new' then
    if not private.crm_can(v_org, 'contacts', 'contacts.create', v_lead.owner_id, true) then
      perform private.forbid('You cannot create contacts.');
    end if;
    insert into public.contacts (organization_id, first_name, last_name, email, phone, whatsapp, job_title, company_id, source_lead_id, owner_id)
    values (
      v_org,
      coalesce(nullif(btrim(v_contact ->> 'first_name'), ''), v_lead.first_name),
      coalesce(v_contact ->> 'last_name', v_lead.last_name),
      coalesce(nullif(v_contact ->> 'email', ''), v_lead.email),
      coalesce(nullif(v_contact ->> 'phone', ''), v_lead.phone),
      v_lead.whatsapp,
      coalesce(v_contact ->> 'job_title', v_lead.job_title),
      v_company_id,
      v_lead.id,
      v_lead.owner_id
    )
    returning id into v_contact_id;
  else
    perform private.fail('A contact is required to convert a lead.');
  end if;

  -- Deal (optional)
  if coalesce((p_payload ->> 'create_deal')::boolean, false) then
    if not private.crm_can(v_org, 'deals', 'deals.create', v_lead.owner_id, true) then
      perform private.forbid('You cannot create deals.');
    end if;
    v_pipeline_id := coalesce((v_deal ->> 'pipeline_id')::uuid,
      (select p.id from public.pipelines p where p.organization_id = v_org and p.is_default limit 1));
    v_stage_id := coalesce((v_deal ->> 'stage_id')::uuid,
      (select s.id from public.pipeline_stages s where s.pipeline_id = v_pipeline_id and s.kind = 'open' order by s.sort_order limit 1));
    if v_pipeline_id is null or v_stage_id is null then
      perform private.fail('No pipeline is configured for deals.');
    end if;
    insert into public.deals (organization_id, name, pipeline_id, stage_id, value, currency, expected_close_date, contact_id, company_id, lead_id, owner_id)
    values (
      v_org,
      coalesce(nullif(btrim(v_deal ->> 'name'), ''), coalesce(v_lead.company_name, v_lead.full_name) || ' — Opportunity'),
      v_pipeline_id, v_stage_id,
      coalesce((v_deal ->> 'value')::numeric, v_lead.estimated_value, 0),
      coalesce(v_deal ->> 'currency', v_lead.currency),
      (v_deal ->> 'expected_close_date')::date,
      v_contact_id, v_company_id, v_lead.id, v_lead.owner_id
    )
    returning id into v_deal_id;
  end if;

  insert into public.lead_conversions (organization_id, lead_id, contact_id, company_id, deal_id, converted_by)
  values (v_org, v_lead.id, v_contact_id, v_company_id, v_deal_id, (select auth.uid()));

  select s.id into v_status_id from public.lead_statuses s
  where s.organization_id = v_org and s.category = 'converted' and s.is_active order by s.sort_order limit 1;
  if v_status_id is null then perform private.fail('No converted lead status is configured.'); end if;

  perform private.allow_workflow('lead_conversion');
  update public.leads set status_id = v_status_id, converted_at = now() where id = v_lead.id;
  update public.activities set contact_id = v_contact_id, deal_id = coalesce(deal_id, v_deal_id)
  where lead_id = v_lead.id and contact_id is null;

  perform private.log_audit('organization', v_org, 'lead.converted', 'leads', v_lead.id, null,
    jsonb_build_object('contact_id', v_contact_id, 'company_id', v_company_id, 'deal_id', v_deal_id));

  perform private.end_workflow('lead_conversion');

  return jsonb_build_object('lead_id', v_lead.id, 'contact_id', v_contact_id, 'company_id', v_company_id,
                            'deal_id', v_deal_id, 'already_converted', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Duplicate review
-- ---------------------------------------------------------------------------

create or replace function public.resolve_duplicate(p_candidate_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.duplicate_candidates%rowtype;
  v_record public.leads%rowtype;
  v_match public.leads%rowtype;
begin
  select * into v_c from public.duplicate_candidates d where d.id = p_candidate_id for update;
  if not found then perform private.fail('Duplicate candidate not found.'); end if;
  if v_c.status <> 'pending' then perform private.fail('This candidate has already been reviewed.'); end if;

  select * into v_record from public.leads l where l.id = v_c.record_id;
  if not private.crm_can(v_c.organization_id, 'leads', 'leads.update', v_record.owner_id, true) then
    perform private.forbid();
  end if;

  if p_action = 'not_duplicate' then
    null;
  elsif p_action = 'archive_record' then
    update public.leads set archived_at = now() where id = v_record.id;
  elsif p_action = 'merge_into_match' then
    if v_c.match_type <> 'lead' then
      perform private.fail('Only lead-to-lead duplicates can be merged. Convert the lead and link the existing contact instead.');
    end if;
    select * into v_match from public.leads l where l.id = v_c.match_id for update;
    if not private.crm_can(v_c.organization_id, 'leads', 'leads.update', v_match.owner_id, true) then
      perform private.forbid('You cannot modify the matching lead.');
    end if;
    if v_record.converted_at is not null then
      perform private.fail('Converted leads cannot be merged.');
    end if;
    update public.leads m set
      email = coalesce(m.email, v_record.email),
      phone = coalesce(m.phone, v_record.phone),
      whatsapp = coalesce(m.whatsapp, v_record.whatsapp),
      company_name = coalesce(m.company_name, v_record.company_name),
      job_title = coalesce(m.job_title, v_record.job_title),
      website = coalesce(m.website, v_record.website),
      estimated_value = coalesce(m.estimated_value, v_record.estimated_value)
    where m.id = v_match.id;
    update public.activities set lead_id = v_match.id where lead_id = v_record.id;
    update public.notes set lead_id = v_match.id where lead_id = v_record.id;
    update public.attachments set lead_id = v_match.id where lead_id = v_record.id;
    insert into public.record_tags (organization_id, tag_id, entity_type, entity_id)
      select organization_id, tag_id, 'lead', v_match.id from public.record_tags
      where entity_type = 'lead' and entity_id = v_record.id
    on conflict do nothing;
    update public.leads set deleted_at = now(), archived_at = now() where id = v_record.id;
    update public.duplicate_candidates set status = 'merged', reviewed_by = (select auth.uid()), reviewed_at = now()
    where status = 'pending' and record_type = 'lead' and record_id = v_record.id and id <> v_c.id;
  else
    perform private.fail('Unknown duplicate action.');
  end if;

  update public.duplicate_candidates set
    status = case p_action when 'not_duplicate' then 'not_duplicate' when 'archive_record' then 'archived' else 'merged' end,
    reviewed_by = (select auth.uid()),
    reviewed_at = now()
  where id = v_c.id;

  perform private.log_audit('organization', v_c.organization_id, 'duplicate.' || p_action, 'leads', v_c.record_id, null,
    jsonb_build_object('match_type', v_c.match_type, 'match_id', v_c.match_id));
  return jsonb_build_object('id', v_c.id, 'action', p_action);
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------------

-- Line arithmetic. NUMERIC round() rounds half away from zero; the
-- TypeScript implementation in src/lib/money.ts mirrors these rules.
create or replace function private.quotation_items_compute()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.quotation_versions%rowtype;
begin
  select * into v_version from public.quotation_versions v where v.id = coalesce(new.version_id, old.version_id);
  if v_version.is_locked or v_version.status not in ('draft', 'changes_requested') then
    if not private.workflow_allowed('quotation') and not private.workflow_allowed('purge') then
      perform private.fail('This quotation version is locked. Create a revision to make changes.');
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  new.line_subtotal := round(new.quantity * new.unit_price, 2);
  new.line_discount := round(new.line_subtotal * new.discount_percent / 100, 2);
  new.line_tax := case when new.tax_category = 'standard'
                       then round((new.line_subtotal - new.line_discount) * new.tax_rate / 100, 2)
                       else 0 end;
  if new.tax_category <> 'standard' then
    new.tax_rate := 0;
  end if;
  new.line_total := new.line_subtotal - new.line_discount + new.line_tax;
  return new;
end;
$$;
create trigger quotation_items_compute before insert or update or delete on public.quotation_items
  for each row execute function private.quotation_items_compute();

create or replace function private.recalculate_quotation_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.allow_workflow('quotation_totals');
  update public.quotation_versions v set
    subtotal = coalesce(t.subtotal, 0),
    discount_total = coalesce(t.discount_total, 0),
    tax_total = coalesce(t.tax_total, 0),
    total = coalesce(t.total, 0)
  from (
    select sum(i.line_subtotal) subtotal, sum(i.line_discount) discount_total, sum(i.line_tax) tax_total, sum(i.line_total) total
    from public.quotation_items i where i.version_id = p_version_id
  ) t
  where v.id = p_version_id;
  perform private.end_workflow('quotation_totals');
end;
$$;

create or replace function private.quotation_items_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.recalculate_quotation_version(coalesce(new.version_id, old.version_id));
  return null;
end;
$$;
create trigger quotation_items_after after insert or update or delete on public.quotation_items
  for each row execute function private.quotation_items_after();

create or replace function private.quotation_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_locked and not private.workflow_allowed('purge') then
      perform private.fail('Locked quotation versions cannot be deleted.');
    end if;
    return old;
  end if;
  if private.workflow_allowed('quotation') then
    return new;
  end if;
  if old.is_locked then
    if private.workflow_allowed('quotation_totals')
       and new.status = old.status and new.is_locked = old.is_locked then
      return new;
    end if;
    perform private.fail('Approved quotation versions are immutable. Create a revision instead.');
  end if;
  if new.status is distinct from old.status or new.is_locked is distinct from old.is_locked
     or new.approved_by is distinct from old.approved_by or new.submitted_by is distinct from old.submitted_by then
    perform private.fail('Quotation status changes must go through the approval workflow.');
  end if;
  return new;
end;
$$;
create trigger quotation_versions_guard before update or delete on public.quotation_versions
  for each row execute function private.quotation_versions_guard();

create or replace function private.quotations_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.workflow_allowed('quotation') and (
    new.internal_status is distinct from old.internal_status
    or new.customer_status is distinct from old.customer_status
    or new.current_version_id is distinct from old.current_version_id
    or new.latest_version_no is distinct from old.latest_version_no
    or new.quote_number is distinct from old.quote_number
  ) then
    perform private.fail('Quotation status changes must go through the quotation workflow.');
  end if;
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;
create trigger quotations_guard before update on public.quotations
  for each row execute function private.quotations_guard();

create or replace function private.insert_quotation_items(p_org uuid, p_version_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_index int := 0;
  v_product public.products%rowtype;
begin
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    perform private.fail('Items must be an array.');
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 200 then
    perform private.fail('A quotation can contain at most 200 items.');
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_index := v_index + 1;
    v_product := null;
    if v_item ->> 'product_id' is not null then
      select * into v_product from public.products p
      where p.id = (v_item ->> 'product_id')::uuid and p.organization_id = p_org;
      if not found then perform private.fail('Product on line ' || v_index || ' was not found.'); end if;
      if v_product.max_discount_percent is not null
         and coalesce((v_item ->> 'discount_percent')::numeric, 0) > v_product.max_discount_percent then
        perform private.fail('Discount on line ' || v_index || ' exceeds the maximum allowed for ' || v_product.name || '.');
      end if;
    end if;
    insert into public.quotation_items (organization_id, version_id, product_id, item_type, name, description, quantity, unit, unit_price, discount_percent, tax_rate, tax_category, sort_order)
    values (
      p_org, p_version_id, v_product.id,
      coalesce(v_item ->> 'item_type', v_product.item_type, 'custom'),
      coalesce(nullif(btrim(v_item ->> 'name'), ''), v_product.name),
      coalesce(v_item ->> 'description', v_product.description),
      coalesce((v_item ->> 'quantity')::numeric, 1),
      coalesce(v_item ->> 'unit', v_product.unit, 'unit'),
      coalesce((v_item ->> 'unit_price')::numeric, v_product.unit_price, 0),
      coalesce((v_item ->> 'discount_percent')::numeric, 0),
      coalesce((v_item ->> 'tax_rate')::numeric, v_product.tax_rate, 0),
      coalesce(v_item ->> 'tax_category', v_product.tax_category, 'standard'),
      v_index
    );
  end loop;
end;
$$;

create or replace function public.create_quotation(p_org uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings jsonb;
  v_quote_id uuid;
  v_version_id uuid;
  v_owner uuid := coalesce((p_payload ->> 'owner_id')::uuid, (select auth.uid()));
  v_validity int;
  v_issue date := coalesce((p_payload ->> 'issue_date')::date, current_date);
begin
  if not private.crm_can(p_org, 'quotations', 'quotations.create', v_owner, true) then
    perform private.forbid();
  end if;
  select s.quotation_settings into v_settings from public.organization_settings s where s.organization_id = p_org;
  v_validity := coalesce((p_payload ->> 'validity_days')::int, (v_settings ->> 'validity_days')::int, 30);

  if p_payload ->> 'deal_id' is not null and not exists (
    select 1 from public.deals d where d.id = (p_payload ->> 'deal_id')::uuid and d.organization_id = p_org) then
    perform private.fail('Deal not found.');
  end if;

  insert into public.quotations (organization_id, quote_number, title, deal_id, contact_id, company_id, currency, approval_required, owner_id, created_by)
  values (
    p_org,
    private.next_document_number(p_org::text, 'quotation', coalesce(nullif(v_settings ->> 'prefix', ''), 'QT')),
    coalesce(nullif(btrim(p_payload ->> 'title'), ''), 'Quotation'),
    (p_payload ->> 'deal_id')::uuid,
    (p_payload ->> 'contact_id')::uuid,
    (p_payload ->> 'company_id')::uuid,
    coalesce(p_payload ->> 'currency', (select o.currency from public.organizations o where o.id = p_org)),
    coalesce((v_settings ->> 'approval_required')::boolean, true),
    v_owner,
    (select auth.uid())
  )
  returning id into v_quote_id;

  insert into public.quotation_versions (organization_id, quotation_id, version_no, issue_date, valid_until, terms, customer_notes, internal_notes, created_by)
  values (p_org, v_quote_id, 1, v_issue, v_issue + v_validity,
          coalesce(p_payload ->> 'terms', v_settings ->> 'default_terms'),
          p_payload ->> 'customer_notes', p_payload ->> 'internal_notes', (select auth.uid()))
  returning id into v_version_id;

  perform private.insert_quotation_items(p_org, v_version_id, p_payload -> 'items');

  perform private.allow_workflow('quotation');
  update public.quotations set current_version_id = v_version_id where id = v_quote_id;
  perform private.log_audit('organization', p_org, 'quotation.created', 'quotations', v_quote_id, null, null);
  perform private.end_workflow('quotation');
  return v_quote_id;
end;
$$;

create or replace function public.save_quotation_draft(p_quotation_id uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  if v_v.is_locked or v_v.status not in ('draft', 'changes_requested') then
    perform private.fail('Only draft quotations can be edited. Create a revision instead.');
  end if;

  update public.quotations set
    title = coalesce(nullif(btrim(p_payload ->> 'title'), ''), title),
    contact_id = case when p_payload ? 'contact_id' then (p_payload ->> 'contact_id')::uuid else contact_id end,
    company_id = case when p_payload ? 'company_id' then (p_payload ->> 'company_id')::uuid else company_id end,
    deal_id = case when p_payload ? 'deal_id' then (p_payload ->> 'deal_id')::uuid else deal_id end
  where id = v_q.id;

  update public.quotation_versions set
    issue_date = coalesce((p_payload ->> 'issue_date')::date, issue_date),
    valid_until = case when p_payload ? 'valid_until' then (p_payload ->> 'valid_until')::date else valid_until end,
    terms = case when p_payload ? 'terms' then p_payload ->> 'terms' else terms end,
    customer_notes = case when p_payload ? 'customer_notes' then p_payload ->> 'customer_notes' else customer_notes end,
    internal_notes = case when p_payload ? 'internal_notes' then p_payload ->> 'internal_notes' else internal_notes end
  where id = v_v.id;

  if p_payload ? 'items' then
    delete from public.quotation_items where version_id = v_v.id;
    perform private.insert_quotation_items(v_q.organization_id, v_v.id, p_payload -> 'items');
  end if;
end;
$$;

create or replace function private.notify_permission_holders(p_org uuid, p_permission text, p_exclude uuid, p_type text, p_title text, p_body text, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (organization_id, user_id, type, title, body, link)
  select p_org, m.user_id, p_type, p_title, p_body, p_link
  from public.organization_memberships m
  join public.organization_roles r on r.id = m.role_id
  where m.organization_id = p_org and m.status = 'active'
    and m.user_id is distinct from p_exclude
    and (r.is_superuser or exists (
      select 1 from public.role_permissions rp where rp.role_id = r.id and rp.permission_key = p_permission));
end;
$$;

create or replace function public.submit_quotation(p_quotation_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  if v_v.status not in ('draft', 'changes_requested') then
    perform private.fail('Only draft quotations can be submitted.');
  end if;
  if not exists (select 1 from public.quotation_items i where i.version_id = v_v.id) then
    perform private.fail('Add at least one line item before submitting.');
  end if;

  perform private.allow_workflow('quotation');
  if v_q.approval_required then
    update public.quotation_versions set status = 'pending_approval', submitted_by = (select auth.uid()), submitted_at = now() where id = v_v.id;
    update public.quotations set internal_status = 'pending_approval' where id = v_q.id;
    insert into public.quotation_approvals (organization_id, quotation_id, version_id, requested_by)
    values (v_q.organization_id, v_q.id, v_v.id, (select auth.uid()));
    perform private.notify_permission_holders(v_q.organization_id, 'quotations.approve', (select auth.uid()),
      'quotation.approval_requested', 'Approval requested: ' || v_q.quote_number, v_q.title, '/app/quotations/' || v_q.id);
    perform private.log_audit('organization', v_q.organization_id, 'quotation.submitted', 'quotations', v_q.id, null, jsonb_build_object('version', v_v.version_no));
    perform private.end_workflow('quotation');
    return 'pending_approval';
  end if;

  update public.quotation_versions set status = 'approved', is_locked = true, submitted_by = (select auth.uid()),
    submitted_at = now(), approved_at = now() where id = v_v.id;
  update public.quotations set internal_status = 'approved' where id = v_q.id;
  perform private.log_audit('organization', v_q.organization_id, 'quotation.finalized', 'quotations', v_q.id, null, jsonb_build_object('version', v_v.version_no));
  perform private.end_workflow('quotation');
  return 'approved';
end;
$$;

create or replace function public.decide_quotation(p_quotation_id uuid, p_decision text, p_comment text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
  v_a public.quotation_approvals%rowtype;
  v_uid uuid := (select auth.uid());
begin
  if p_decision not in ('approved', 'changes_requested', 'rejected') then
    perform private.fail('Invalid decision.');
  end if;
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_allowed(v_q.organization_id, 'quotations', 'quotations.approve', true)
     or not private.crm_can(v_q.organization_id, 'quotations', 'quotations.approve', v_q.owner_id, true) then
    perform private.forbid('You are not an approver for this quotation.');
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  select * into v_a from public.quotation_approvals a where a.version_id = v_v.id and a.decision = 'pending' for update;
  if not found then perform private.fail('There is no pending approval for this quotation.'); end if;

  if v_uid = v_a.requested_by or v_uid = v_q.owner_id or v_uid = v_v.created_by then
    perform private.forbid('You cannot approve a quotation you prepared or submitted.');
  end if;
  if p_decision <> 'approved' and coalesce(btrim(p_comment), '') = '' then
    perform private.fail('A comment is required when requesting changes or rejecting.');
  end if;

  perform private.allow_workflow('quotation');
  update public.quotation_approvals set decision = p_decision, decided_by = v_uid, decided_at = now(), comment = p_comment where id = v_a.id;
  update public.quotation_versions set
    status = p_decision,
    is_locked = (p_decision = 'approved'),
    approved_by = case when p_decision = 'approved' then v_uid else null end,
    approved_at = case when p_decision = 'approved' then now() else null end
  where id = v_v.id;
  update public.quotations set internal_status = p_decision where id = v_q.id;

  insert into public.notifications (organization_id, user_id, type, title, body, link)
  values (v_q.organization_id, v_a.requested_by, 'quotation.' || p_decision,
          'Quotation ' || v_q.quote_number || ': ' || replace(p_decision, '_', ' '), p_comment, '/app/quotations/' || v_q.id);
  perform private.log_audit('organization', v_q.organization_id, 'quotation.' || p_decision, 'quotations', v_q.id, p_comment,
    jsonb_build_object('version', v_v.version_no));
  perform private.end_workflow('quotation');
  return p_decision;
end;
$$;

create or replace function public.mark_quotation_sent(p_quotation_id uuid, p_channel text default 'email')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.send', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  if v_q.internal_status <> 'approved' then
    perform private.fail('Only approved quotations can be sent to the customer.');
  end if;
  if v_q.customer_status in ('accepted', 'declined') then
    perform private.fail('The customer has already responded to this quotation.');
  end if;
  perform private.allow_workflow('quotation');
  update public.quotations set customer_status = 'sent', sent_at = now() where id = v_q.id;
  insert into public.quotation_responses (organization_id, quotation_id, version_id, event, channel, recorded_by)
  values (v_q.organization_id, v_q.id, v_q.current_version_id, 'sent', p_channel, (select auth.uid()));
  perform private.log_audit('organization', v_q.organization_id, 'quotation.sent', 'quotations', v_q.id, null, jsonb_build_object('channel', p_channel));
  perform private.end_workflow('quotation');
end;
$$;

create or replace function public.record_quotation_response(p_quotation_id uuid, p_event text, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
begin
  if p_event not in ('accepted', 'declined', 'revision_requested') then
    perform private.fail('Invalid customer response.');
  end if;
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  if v_q.customer_status <> 'sent' then
    perform private.fail('Customer responses can only be recorded for sent quotations.');
  end if;
  perform private.allow_workflow('quotation');
  if p_event in ('accepted', 'declined') then
    update public.quotations set customer_status = p_event, responded_at = now() where id = v_q.id;
  end if;
  insert into public.quotation_responses (organization_id, quotation_id, version_id, event, channel, notes, recorded_by)
  values (v_q.organization_id, v_q.id, v_q.current_version_id, p_event, 'manual', p_notes, (select auth.uid()));
  perform private.log_audit('organization', v_q.organization_id, 'quotation.customer_' || p_event, 'quotations', v_q.id, p_notes, null);
  perform private.end_workflow('quotation');
end;
$$;

create or replace function public.create_quotation_revision(p_quotation_id uuid, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
  v_new_id uuid;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null for update;
  if not found then perform private.fail('Quotation not found.'); end if;
  if not private.crm_can(v_q.organization_id, 'quotations', 'quotations.update', v_q.owner_id, true) then
    perform private.forbid();
  end if;
  if v_q.customer_status = 'accepted' then
    perform private.fail('Accepted quotations cannot be revised.');
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id for update;
  if v_v.status in ('draft', 'changes_requested') then
    perform private.fail('The current version is still editable; no revision is needed.');
  end if;
  if v_v.status = 'pending_approval' then
    perform private.fail('Wait for the pending approval decision before creating a revision.');
  end if;

  perform private.allow_workflow('quotation');
  insert into public.quotation_versions (organization_id, quotation_id, version_no, issue_date, valid_until, terms, customer_notes, internal_notes, created_by)
  values (v_q.organization_id, v_q.id, v_q.latest_version_no + 1, current_date,
          current_date + greatest(coalesce(v_v.valid_until - v_v.issue_date, 30), 1),
          v_v.terms, v_v.customer_notes,
          concat_ws(E'\n', v_v.internal_notes, case when p_reason is not null then 'Revision reason: ' || p_reason end),
          (select auth.uid()))
  returning id into v_new_id;

  insert into public.quotation_items (organization_id, version_id, product_id, item_type, name, description, quantity, unit, unit_price, discount_percent, tax_rate, tax_category, sort_order)
  select organization_id, v_new_id, product_id, item_type, name, description, quantity, unit, unit_price, discount_percent, tax_rate, tax_category, sort_order
  from public.quotation_items where version_id = v_v.id;

  update public.quotation_versions set status = 'superseded' where id = v_v.id;
  update public.quotations set current_version_id = v_new_id, latest_version_no = v_q.latest_version_no + 1,
    internal_status = 'draft', customer_status = 'not_sent', sent_at = null, responded_at = null
  where id = v_q.id;

  perform private.log_audit('organization', v_q.organization_id, 'quotation.revised', 'quotations', v_q.id, p_reason,
    jsonb_build_object('from_version', v_v.version_no, 'to_version', v_q.latest_version_no + 1));
  perform private.end_workflow('quotation');
  return v_new_id;
end;
$$;

create or replace function public.duplicate_quotation(p_quotation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotations%rowtype;
  v_v public.quotation_versions%rowtype;
  v_items jsonb;
begin
  select * into v_q from public.quotations q where q.id = p_quotation_id and q.deleted_at is null;
  if not found or not private.crm_can(v_q.organization_id, 'quotations', 'quotations.read', v_q.owner_id, false) then
    perform private.fail('Quotation not found.');
  end if;
  select * into v_v from public.quotation_versions v where v.id = v_q.current_version_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', product_id, 'item_type', item_type, 'name', name, 'description', description, 'quantity', quantity,
    'unit', unit, 'unit_price', unit_price, 'discount_percent', discount_percent, 'tax_rate', tax_rate, 'tax_category', tax_category
  ) order by sort_order), '[]'::jsonb) into v_items
  from public.quotation_items where version_id = v_v.id;

  return public.create_quotation(v_q.organization_id, jsonb_build_object(
    'title', v_q.title || ' (copy)', 'deal_id', v_q.deal_id, 'contact_id', v_q.contact_id, 'company_id', v_q.company_id,
    'currency', v_q.currency, 'terms', v_v.terms, 'customer_notes', v_v.customer_notes, 'items', v_items));
end;
$$;

-- Audit triggers for core CRM entities --------------------------------------

create trigger leads_audit after insert or update or delete on public.leads for each row execute function private.audit_row('organization', 'leads');
create trigger contacts_audit after insert or update or delete on public.contacts for each row execute function private.audit_row('organization', 'contacts');
create trigger companies_audit after insert or update or delete on public.companies for each row execute function private.audit_row('organization', 'companies');
create trigger deals_audit after insert or update or delete on public.deals for each row execute function private.audit_row('organization', 'deals');
create trigger products_audit after insert or update or delete on public.products for each row execute function private.audit_row('organization', 'products');
create trigger quotations_audit after insert or delete on public.quotations for each row execute function private.audit_row('organization', 'quotations');
create trigger organization_roles_audit after insert or update or delete on public.organization_roles for each row execute function private.audit_row('organization', 'organization_roles');
create trigger role_permissions_audit after insert or update or delete on public.role_permissions for each row execute function private.audit_row('organization', 'role_permissions');
create trigger organization_memberships_audit after insert or update or delete on public.organization_memberships for each row execute function private.audit_row('organization', 'organization_memberships');
create trigger integration_configurations_audit after insert or update or delete on public.integration_configurations for each row execute function private.audit_row('organization', 'integration_configurations');
create trigger organization_settings_audit after update on public.organization_settings for each row execute function private.audit_row('organization', 'organization_settings');
