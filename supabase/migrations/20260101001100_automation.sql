-- AJIX CRM — 1100 Workflow automation. Declarative trigger → conditions →
-- actions. No customer-supplied code is ever executed. Loop prevention via a
-- transaction-local depth counter (max depth 3) plus per-workflow hourly
-- execution limits.

create or replace function private.automation_depth()
returns int
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('ajix.automation_depth', true), ''), '0')::int
$$;

create or replace function private.queue_automation(p_org uuid, p_event text, p_entity text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.automation_depth() >= 3 then
    return;
  end if;
  if not private.module_enabled_system(p_org, 'automation') then
    return;
  end if;
  insert into public.automation_executions (organization_id, workflow_id, trigger_event, entity_type, entity_id, depth)
  select p_org, w.id, p_event, p_entity, p_id, private.automation_depth()
  from public.automation_workflows w
  where w.organization_id = p_org and w.trigger_event = p_event and w.is_active;
end;
$$;

-- module_enabled() depends on the caller's session only for activation rows,
-- which are tenant data, so it is safe to reuse in a system context.
create or replace function private.module_enabled_system(p_org uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.module_enabled(p_org, p_module)
$$;

create or replace function private.automation_lead_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_automation(new.organization_id, 'lead.created', 'lead', new.id);
  else
    if new.owner_id is distinct from old.owner_id then
      perform private.queue_automation(new.organization_id, 'lead.assigned', 'lead', new.id);
    end if;
    if new.status_id is distinct from old.status_id then
      perform private.queue_automation(new.organization_id, 'lead.status_changed', 'lead', new.id);
    end if;
  end if;
  return null;
end;
$$;
create trigger leads_automation after insert or update of owner_id, status_id on public.leads
  for each row execute function private.automation_lead_trigger();

create or replace function private.automation_deal_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_automation(new.organization_id, 'deal.created', 'deal', new.id);
  elsif new.stage_id is distinct from old.stage_id then
    perform private.queue_automation(new.organization_id, 'deal.stage_changed', 'deal', new.id);
  end if;
  return null;
end;
$$;
create trigger deals_automation after insert or update of stage_id on public.deals
  for each row execute function private.automation_deal_trigger();

create or replace function private.automation_quotation_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.internal_status = 'approved' and old.internal_status is distinct from 'approved' then
    perform private.queue_automation(new.organization_id, 'quotation.approved', 'quotation', new.id);
  end if;
  return null;
end;
$$;
create trigger quotations_automation after update of internal_status on public.quotations
  for each row execute function private.automation_quotation_trigger();

-- Entity snapshot used for condition evaluation (whitelisted fields only).
create or replace function private.automation_entity(p_entity text, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_entity
    when 'lead' then (
      select jsonb_build_object('organization_id', l.organization_id, 'owner_id', l.owner_id, 'priority', l.priority, 'score', l.score,
        'status_key', s.key, 'source_key', src.key, 'estimated_value', l.estimated_value, 'email', l.email, 'full_name', l.full_name)
      from public.leads l join public.lead_statuses s on s.id = l.status_id left join public.lead_sources src on src.id = l.source_id
      where l.id = p_id and l.deleted_at is null)
    when 'deal' then (
      select jsonb_build_object('organization_id', d.organization_id, 'owner_id', d.owner_id, 'value', d.value, 'stage_id', d.stage_id,
        'pipeline_id', d.pipeline_id, 'status', d.status, 'probability', d.probability, 'name', d.name, 'contact_id', d.contact_id)
      from public.deals d where d.id = p_id and d.deleted_at is null)
    when 'quotation' then (
      select jsonb_build_object('organization_id', q.organization_id, 'owner_id', q.owner_id, 'total', v.total, 'deal_id', q.deal_id,
        'contact_id', q.contact_id, 'name', q.quote_number)
      from public.quotations q join public.quotation_versions v on v.id = q.current_version_id where q.id = p_id)
    when 'activity' then (
      select jsonb_build_object('organization_id', a.organization_id, 'owner_id', a.owner_id, 'priority', a.priority, 'type', a.type,
        'lead_id', a.lead_id, 'deal_id', a.deal_id, 'name', a.subject)
      from public.activities a where a.id = p_id)
  end
$$;

create or replace function private.automation_condition_matches(p_entity jsonb, p_condition jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_field text := p_condition ->> 'field';
  v_op text := coalesce(p_condition ->> 'operator', 'eq');
  v_actual jsonb := p_entity -> v_field;
  v_expected jsonb := p_condition -> 'value';
begin
  if v_field is null or v_field not in ('owner_id', 'priority', 'score', 'status_key', 'source_key', 'estimated_value', 'value',
                                        'stage_id', 'pipeline_id', 'status', 'probability', 'total', 'type') then
    return false;
  end if;
  return case v_op
    when 'eq' then v_actual #>> '{}' = v_expected #>> '{}'
    when 'neq' then v_actual #>> '{}' is distinct from v_expected #>> '{}'
    when 'in' then jsonb_typeof(v_expected) = 'array' and v_expected ? (v_actual #>> '{}')
    when 'gt' then (v_actual #>> '{}')::numeric > (v_expected #>> '{}')::numeric
    when 'gte' then (v_actual #>> '{}')::numeric >= (v_expected #>> '{}')::numeric
    when 'lt' then (v_actual #>> '{}')::numeric < (v_expected #>> '{}')::numeric
    when 'lte' then (v_actual #>> '{}')::numeric <= (v_expected #>> '{}')::numeric
    when 'is_empty' then v_actual is null or v_actual = 'null'::jsonb or v_actual #>> '{}' = ''
    when 'is_not_empty' then not (v_actual is null or v_actual = 'null'::jsonb or v_actual #>> '{}' = '')
    else false
  end;
exception when others then
  return false;
end;
$$;

create or replace function private.automation_run_action(p_exec public.automation_executions, p_entity jsonb, p_action jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := p_action ->> 'type';
  v_org uuid := p_exec.organization_id;
  v_target uuid;
  v_id uuid;
begin
  if v_type = 'assign_owner' then
    v_target := (p_action ->> 'user_id')::uuid;
    if not exists (select 1 from public.organization_memberships m where m.organization_id = v_org and m.user_id = v_target and m.status = 'active') then
      raise exception 'Assignee is not an active member.';
    end if;
    if p_exec.entity_type = 'lead' then update public.leads set owner_id = v_target where id = p_exec.entity_id and organization_id = v_org;
    elsif p_exec.entity_type = 'deal' then update public.deals set owner_id = v_target where id = p_exec.entity_id and organization_id = v_org;
    else raise exception 'assign_owner is not supported for %', p_exec.entity_type; end if;
    return jsonb_build_object('type', v_type, 'ok', true, 'user_id', v_target);

  elsif v_type = 'create_task' then
    v_target := case when coalesce(p_action ->> 'assign_to', 'owner') = 'owner' then (p_entity ->> 'owner_id')::uuid
                     else (p_action ->> 'assign_to')::uuid end;
    insert into public.activities (organization_id, type, subject, description, priority, due_at, owner_id, lead_id, deal_id, quotation_id)
    values (v_org, coalesce(p_action ->> 'task_type', 'task'), left(coalesce(p_action ->> 'subject', 'Follow up'), 300), p_action ->> 'description',
            coalesce(p_action ->> 'priority', 'medium'), now() + make_interval(hours => coalesce((p_action ->> 'due_in_hours')::int, 24)), v_target,
            case when p_exec.entity_type = 'lead' then p_exec.entity_id end,
            case when p_exec.entity_type = 'deal' then p_exec.entity_id end,
            case when p_exec.entity_type = 'quotation' then p_exec.entity_id end)
    returning id into v_id;
    return jsonb_build_object('type', v_type, 'ok', true, 'activity_id', v_id);

  elsif v_type = 'notify' then
    v_target := case when coalesce(p_action ->> 'recipient', 'owner') = 'owner' then (p_entity ->> 'owner_id')::uuid
                     else (p_action ->> 'recipient')::uuid end;
    if v_target is null then return jsonb_build_object('type', v_type, 'ok', false, 'reason', 'no recipient'); end if;
    insert into public.notifications (organization_id, user_id, type, title, body, link)
    values (v_org, v_target, 'automation', left(coalesce(p_action ->> 'title', 'Automation'), 200), p_action ->> 'body',
            '/app/' || case p_exec.entity_type when 'lead' then 'leads/' when 'deal' then 'deals/' when 'quotation' then 'quotations/' else 'activities' end
              || case when p_exec.entity_type in ('lead', 'deal', 'quotation') then p_exec.entity_id::text else '' end);
    return jsonb_build_object('type', v_type, 'ok', true);

  elsif v_type = 'send_email' then
    if not exists (select 1 from public.email_templates t where t.id = (p_action ->> 'template_id')::uuid and t.organization_id = v_org and t.is_active) then
      raise exception 'Email template not found or inactive.';
    end if;
    perform public.enqueue_job('email.send', jsonb_build_object('organization_id', v_org, 'template_id', p_action ->> 'template_id',
      'entity_type', p_exec.entity_type, 'entity_id', p_exec.entity_id), v_org, now(), 'automation:' || p_exec.id || ':' || (p_action ->> 'template_id'));
    return jsonb_build_object('type', v_type, 'ok', true, 'queued', true);

  elsif v_type = 'update_field' then
    if p_exec.entity_type = 'lead' and p_action ->> 'field' = 'priority' then
      update public.leads set priority = p_action ->> 'value' where id = p_exec.entity_id and organization_id = v_org;
    elsif p_exec.entity_type = 'lead' and p_action ->> 'field' = 'score' then
      update public.leads set score = (p_action ->> 'value')::int where id = p_exec.entity_id and organization_id = v_org;
    elsif p_exec.entity_type = 'lead' and p_action ->> 'field' = 'status_key' then
      update public.leads set status_id = (select s.id from public.lead_statuses s where s.organization_id = v_org and s.key = p_action ->> 'value' and s.category <> 'converted')
      where id = p_exec.entity_id and organization_id = v_org
        and exists (select 1 from public.lead_statuses s where s.organization_id = v_org and s.key = p_action ->> 'value' and s.category <> 'converted');
    elsif p_exec.entity_type = 'deal' and p_action ->> 'field' = 'probability' then
      update public.deals set probability = (p_action ->> 'value')::int where id = p_exec.entity_id and organization_id = v_org;
    else
      raise exception 'Field % cannot be updated by automation.', p_action ->> 'field';
    end if;
    return jsonb_build_object('type', v_type, 'ok', true);

  elsif v_type = 'add_tag' then
    if p_exec.entity_type not in ('lead', 'deal') then raise exception 'Tags are supported on leads and deals.'; end if;
    insert into public.record_tags (organization_id, tag_id, entity_type, entity_id)
    select v_org, t.id, p_exec.entity_type, p_exec.entity_id from public.tags t where t.id = (p_action ->> 'tag_id')::uuid and t.organization_id = v_org
    on conflict do nothing;
    return jsonb_build_object('type', v_type, 'ok', true);
  end if;
  raise exception 'Unknown action type %', v_type;
end;
$$;

create or replace function public.process_automation(p_limit int default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exec public.automation_executions%rowtype;
  v_wf public.automation_workflows%rowtype;
  v_entity jsonb;
  v_cond jsonb;
  v_action jsonb;
  v_results jsonb;
  v_matched boolean;
  v_done int := 0;
  v_recent int;
begin
  -- Queue task.overdue events once per overdue task.
  insert into public.automation_executions (organization_id, workflow_id, trigger_event, entity_type, entity_id)
  select a.organization_id, w.id, 'task.overdue', 'activity', a.id
  from public.activities a
  join public.automation_workflows w on w.organization_id = a.organization_id and w.trigger_event = 'task.overdue' and w.is_active
  where a.status in ('open', 'in_progress') and a.due_at < now() and a.deleted_at is null
    and not exists (select 1 from public.automation_executions e where e.workflow_id = w.id and e.entity_id = a.id);

  for v_exec in
    select * from public.automation_executions e
    where e.status = 'queued' or (e.status = 'failed' and e.attempts < 3 and e.finished_at < now() - interval '5 minutes')
    order by e.created_at
    limit greatest(1, least(p_limit, 500))
    for update skip locked
  loop
    select * into v_wf from public.automation_workflows w where w.id = v_exec.workflow_id;
    update public.automation_executions set status = 'running', started_at = now(), attempts = attempts + 1 where id = v_exec.id;

    if not v_wf.is_active then
      update public.automation_executions set status = 'skipped', error = 'Workflow disabled', finished_at = now() where id = v_exec.id;
      continue;
    end if;
    select count(*) into v_recent from public.automation_executions e
    where e.workflow_id = v_wf.id and e.status = 'succeeded' and e.finished_at > now() - interval '1 hour';
    if v_recent >= v_wf.max_runs_per_hour then
      update public.automation_executions set status = 'skipped', error = 'Hourly execution limit reached', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    v_entity := private.automation_entity(v_exec.entity_type, v_exec.entity_id);
    if v_entity is null then
      update public.automation_executions set status = 'skipped', error = 'Record no longer exists', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    v_matched := true;
    for v_cond in select * from jsonb_array_elements(v_wf.conditions) loop
      if not private.automation_condition_matches(v_entity, v_cond) then
        v_matched := false;
        exit;
      end if;
    end loop;
    if not v_matched then
      update public.automation_executions set status = 'skipped', error = 'Conditions not met', finished_at = now() where id = v_exec.id;
      continue;
    end if;

    begin
      perform set_config('ajix.automation_depth', (v_exec.depth + 1)::text, true);
      v_results := '[]'::jsonb;
      for v_action in select * from jsonb_array_elements(v_wf.actions) loop
        v_results := v_results || jsonb_build_array(private.automation_run_action(v_exec, v_entity, v_action));
      end loop;
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'succeeded', result = v_results, error = null, finished_at = now() where id = v_exec.id;
      update public.automation_workflows set run_count = run_count + 1, last_run_at = now() where id = v_wf.id;
    exception when others then
      perform set_config('ajix.automation_depth', '0', true);
      update public.automation_executions set status = 'failed', error = left(sqlerrm, 1000), finished_at = now() where id = v_exec.id;
    end;
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('processed', v_done);
end;
$$;

revoke execute on function public.process_automation(int) from public, anon, authenticated;
grant execute on function public.process_automation(int) to service_role;
